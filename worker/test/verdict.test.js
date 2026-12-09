import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseInfo } from "../src/normalize.js";
import { buildVerdict, parseTokenPools } from "../src/verdict.js";

const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));
const NOW = Date.parse("2026-12-09T12:00:00Z");

const goodInfo = () => ({ ...parseInfo(fx("token_info.json")), top10Pct: 15, honeypot: "no" });
const pool = (o = {}) => ({ address: "P", createdAt: "2026-11-01T00:00:00Z", reserveUsd: 250_000, tx: { h1: { buys: 400, sells: 380 } }, ...o, quoteLiqUsd: o.quoteLiqUsd !== undefined ? o.quoteLiqUsd : (o.reserveUsd ?? 250_000) / 2 });
const line = (v, id) => v.checks.find((l) => l.id === id);

test("a mature, locked-down token has no red flags", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool()], now: NOW });
  assert.equal(v.level, "ok");
  assert.equal(line(v, "mint").level, "ok");
  assert.equal(line(v, "freeze").level, "ok");
});

test("a live mint authority is high risk with plain words", () => {
  const i = goodInfo(); i.mintAuthority = true;
  const v = buildVerdict({ info: i, pools: [pool({ createdAt: "2026-12-09T10:00:00Z", reserveUsd: 8_000 })], now: NOW });
  assert.equal(v.level, "bad");
  assert.match(line(v, "mint").text, /mint/i);
  // an old, deep pool: still not green, but not red on this line alone
  assert.equal(line(buildVerdict({ info: i, pools: [pool()], now: NOW }), "mint").level, "warn");
});

test("honeypot yes is high risk, unknown is shown as not checked", () => {
  const i = goodInfo(); i.honeypot = "yes";
  assert.equal(line(buildVerdict({ info: i, pools: [pool()], now: NOW }), "honeypot").level, "bad");
  const j = goodInfo(); j.honeypot = "unknown";
  assert.equal(line(buildVerdict({ info: j, pools: [pool()], now: NOW }), "honeypot").level, "unknown");
});

test("a pool a few minutes old and thin is flagged", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ createdAt: "2026-12-09T11:50:00Z", reserveUsd: 1200 })], now: NOW });
  assert.equal(line(v, "age").level, "warn");
  assert.match(line(v, "age").text, /10 minutes/);
  assert.equal(line(v, "liquidity").level, "bad");
  assert.equal(v.level, "bad");
});

test("holder concentration thresholds", () => {
  const mk = (p) => { const i = goodInfo(); i.top10Pct = p; return line(buildVerdict({ info: i, pools: [pool()], now: NOW }), "holders").level; };
  assert.equal(mk(12), "ok");
  assert.equal(mk(35), "warn");
  assert.equal(mk(62), "bad");
});

test("heavy selling in the last hour warns, a thin hour does not", () => {
  const heavy = buildVerdict({ info: goodInfo(), pools: [pool({ tx: { h1: { buys: 60, sells: 340 } } })], now: NOW });
  assert.equal(line(heavy, "sells").level, "warn");
  const thin = buildVerdict({ info: goodInfo(), pools: [pool({ tx: { h1: { buys: 1, sells: 6 } } })], now: NOW });
  assert.notEqual(line(thin, "sells").level, "warn");
});

test("trades are read across all of the token's pools, not just the deepest", () => {
  const quiet = pool({ tx: { h1: { buys: 2, sells: 3 } } });
  const busy = pool({ address: "P2", reserveUsd: 1000, tx: { h1: { buys: 40, sells: 300 } } });
  const v = buildVerdict({ info: goodInfo(), pools: [quiet, busy], now: NOW });
  assert.equal(line(v, "sells").level, "warn");
  assert.match(line(v, "sells").text, /88%/);
});

test("missing data is unknown, never a pass", () => {
  const i = goodInfo(); i.mintAuthority = null; i.freezeAuthority = null; i.top10Pct = null; i.gtScore = null;
  const v = buildVerdict({ info: i, pools: [], now: NOW });
  assert.equal(line(v, "mint").level, "unknown");
  assert.equal(line(v, "holders").level, "unknown");
  assert.equal(line(v, "liquidity").level, "unknown");
  assert.notEqual(v.level, "ok");
});

test("an unchecked honeypot flag alone does not downgrade an otherwise clean token", () => {
  const i = goodInfo(); i.honeypot = "unknown";
  assert.equal(buildVerdict({ info: i, pools: [pool()], now: NOW }).level, "ok");
});

test("a brand-new token with unknown holders is a warning, not a pass", () => {
  const i = goodInfo(); i.top10Pct = null; i.gtScore = null;
  const v = buildVerdict({ info: i, pools: [pool({ createdAt: "2026-12-09T11:58:00Z", reserveUsd: 9000 })], now: NOW });
  assert.equal(v.level, "warn");
  assert.equal(line(v, "holders").level, "unknown");
});

test("every line carries the CoinGecko source", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool()], now: NOW });
  assert.ok(v.lines.every((l) => l.source === "CoinGecko"));
});

test("parseTokenPools takes the deepest pool first", () => {
  const p = parseTokenPools(fx("token_pools.json"));
  assert.ok(Array.isArray(p) && p.length > 0);
  for (let i = 1; i < p.length; i++) assert.ok(p[i - 1].reserveUsd >= p[i].reserveUsd);
  assert.ok(typeof p[0].address === "string");
});

test("ages read naturally in the singular", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ createdAt: new Date(NOW - 60_000).toISOString() })], now: NOW });
  assert.match(line(v, "age").text, /only 1 minute old/);
});

test("a pool under 30 days old never reads as green", () => {
  const v = buildVerdict({ info: { ...goodInfo(), mintAuthority: false, freezeAuthority: false, honeypot: "no", top10Pct: 10, gtScore: 90 }, pools: [pool({ createdAt: new Date(NOW - 10 * 86_400_000).toISOString() })], now: NOW });
  assert.equal(v.level, "warn");
  assert.equal(v.headline, "Be careful");
  assert.equal(line(v, "age").level, "warn");
  assert.match(line(v, "age").text, /10 days/);
});

test("a pool of 30 days or more with the same data is green", () => {
  const v = buildVerdict({ info: { ...goodInfo(), mintAuthority: false, freezeAuthority: false, honeypot: "no", top10Pct: 10, gtScore: 90 }, pools: [pool({ createdAt: new Date(NOW - 45 * 86_400_000).toISOString() })], now: NOW });
  assert.equal(v.level, "ok");
});

test("all unknown checks are folded into one plain line for the card, while checks keeps each", () => {
  const i = goodInfo(); i.honeypot = "unknown"; i.top10Pct = null;
  const v = buildVerdict({ info: i, pools: [pool({ tx: { h1: { buys: 1, sells: 1 } } })], now: NOW });
  const unknown = v.lines.filter((l) => l.level === "unknown");
  assert.equal(unknown.length, 1);
  assert.match(unknown[0].text, /honeypot check/);
  assert.match(unknown[0].text, /holder spread/);
  assert.match(unknown[0].text, /recent trades/);
  assert.ok(v.checks.filter((l) => l.level === "unknown").length >= 3);
  assert.ok(v.lines.length < v.checks.length);
});

test("nothing unknown means no unknown line", () => {
  const v = buildVerdict({ info: { ...goodInfo(), honeypot: "no" }, pools: [pool()], now: NOW });
  assert.equal(v.lines.filter((l) => l.level === "unknown").length, 0);
});

test("price and one-hour change of the main pool ride along for the card", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ priceUsd: 0.0123, change1h: -4.2 })], now: NOW });
  assert.equal(v.market.priceUsd, 0.0123);
  assert.equal(v.market.change1h, -4.2);
});

const withdraw = (v) => v.checks.find((l) => l.id === "withdraw");

test("parseTokenPools carries the dex id", () => {
  const f = fx("token_pools.json");
  f.data[0].relationships = { dex: { data: { id: "pumpswap" } } };
  assert.equal(parseTokenPools(f).find((p) => p.dex === "pumpswap") !== undefined, true);
});

test("a young Meteora DAMM v2 pool warns that the liquidity owner can withdraw it in one transaction, worded by pool type", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ dex: "meteora-damm-v2", createdAt: "2026-12-09T10:00:00Z", reserveUsd: 40_000 })], now: NOW });
  const l = withdraw(v);
  assert.equal(l.level, "warn");
  assert.match(l.text, /one transaction/);
  assert.match(l.text, /cannot see/i);
  assert.equal(v.level === "ok", false);
});

test("an established pool of that type gets no withdraw line", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ dex: "meteora-damm-v2", createdAt: "2025-01-01T00:00:00Z", reserveUsd: 900_000 })], now: NOW });
  assert.equal(withdraw(v), undefined);
});

test("PumpSwap: wallet-created warns, pump.fun graduation is a note, unread is unknown, all labelled as read on chain", () => {
  const young = (lp) => buildVerdict({ info: goodInfo(), pools: [pool({ dex: "pumpswap", createdAt: "2026-12-09T10:00:00Z", reserveUsd: 40_000 })], lp, now: NOW });
  const w = withdraw(young("wallet"));
  assert.equal(w.level, "warn");
  assert.equal(w.source, "Solana RPC");
  assert.match(w.text, /regular wallet/);
  assert.match(w.text, /one transaction/);
  const m = withdraw(young("migration"));
  assert.equal(m.level, "note");
  assert.match(m.text, /pump\.fun/);
  assert.equal(withdraw(young(null)).level, "unknown");
  assert.equal(withdraw(young(undefined)).level, "unknown");
});

test("tokens still on a launch curve say there is no liquidity owner to pull it", () => {
  for (const dex of ["pump-fun", "meteora-dbc"]) {
    const l = withdraw(buildVerdict({ info: goodInfo(), pools: [pool({ dex, createdAt: "2026-12-09T10:00:00Z", reserveUsd: 5_000 })], now: NOW }));
    assert.equal(l.level, "note");
    assert.match(l.text, /launch curve/);
  }
});

test("a pool type we have not checked gets no line, never a guess", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ dex: "orca", createdAt: "2026-12-09T10:00:00Z", reserveUsd: 40_000 })], now: NOW });
  assert.equal(withdraw(v), undefined);
});

test("a token that also has a pool on another venue is not described as still on its launch curve", () => {
  const v = buildVerdict({ info: goodInfo(), pools: [pool({ address: "C", dex: "pump-fun", createdAt: "2026-12-09T10:00:00Z", reserveUsd: 9_000 }), pool({ address: "A", dex: "pumpswap", createdAt: "2026-12-09T11:00:00Z", reserveUsd: 3_000 })], now: NOW });
  const l = withdraw(v);
  assert.equal(l === undefined || !/launch curve/.test(l.text), true);
});

test("a dead pool (almost no real liquidity or price down 90%+) gets no green sells or GT Score tick", () => {
  const dead = pool({ createdAt: "2026-12-09T11:20:00Z", reserveUsd: 3, quoteLiqUsd: 0.5, change1h: -100, tx: { h1: { buys: 40, sells: 50 } } });
  const i = { ...goodInfo(), gtScore: 57 };
  const v = buildVerdict({ info: i, pools: [dead], now: NOW });
  assert.equal(v.level, "bad");
  for (const id of ["sells", "score"]) assert.ok(!v.lines.some((l) => l.id === id && l.level === "ok"), id + " must not be green on a dead pool");
  // price down 90%+ alone, with some liquidity left, has the same effect
  const crashed = pool({ createdAt: "2026-12-09T11:20:00Z", reserveUsd: 20_000, change1h: -93, tx: { h1: { buys: 40, sells: 50 } } });
  const w = buildVerdict({ info: i, pools: [crashed], now: NOW });
  for (const id of ["sells", "score"]) assert.ok(!w.lines.some((l) => l.id === id && l.level === "ok"), id + " must not be green after a 90% crash");
  // a healthy pool still gets them
  const h = buildVerdict({ info: i, pools: [pool({ change1h: -5, tx: { h1: { buys: 400, sells: 300 } } })], now: NOW });
  assert.equal(line(h, "sells").level, "ok");
  assert.equal(line(h, "score").level, "ok");
});

test("liquidity wording never says '$0 of real liquidity'; launch curves get curve wording", () => {
  const curve = pool({ dex: "pump-fun", createdAt: "2026-12-09T11:58:00Z", reserveUsd: 5, quoteLiqUsd: 0.2 });
  const v = buildVerdict({ info: goodInfo(), pools: [curve], now: NOW });
  const t = line(v, "liquidity").text;
  assert.equal(line(v, "liquidity").level, "bad");
  assert.doesNotMatch(t, /\$0\b/);
  assert.match(t, /almost no real money/i);
  assert.match(line(v, "withdraw").text, /launch curve/i);
  const amm = pool({ dex: "pumpswap", createdAt: "2026-12-09T11:58:00Z", reserveUsd: 5, quoteLiqUsd: 0.2 });
  const t2 = line(buildVerdict({ info: goodInfo(), pools: [amm], now: NOW }), "liquidity").text;
  assert.doesNotMatch(t2, /\$0\b/);
  assert.match(t2, /under \$1/i);
});

test("v0.5.3: a share of sells above 55% is amber, below 45% is green, in between is neutral", () => {
  const at = (b, s) => line(buildVerdict({ info: goodInfo(), pools: [pool({ tx: { h1: { buys: b, sells: s } } })], now: NOW }), "sells");
  assert.equal(at(40, 60).level, "warn"); // 60%
  assert.equal(at(41, 59).level, "warn"); // 59%, the stranger-test case
  assert.equal(at(70, 30).level, "ok"); // 30%
  assert.equal(at(54, 46).level, "note"); // 46%
  assert.equal(at(45, 55).level, "note"); // exactly 55% is still neutral
  assert.equal(at(44, 56).level, "warn"); // 56%
});

test("v0.5.3: CoinGecko's exact 0 for a 1 h price change means no movement data and is not shown as +0.0%", () => {
  const v = (h1) => parseTokenPools({ data: [{ attributes: { address: "P", reserve_in_usd: "10", price_change_percentage: { h1 }, base_token_price_usd: "1" }, relationships: { dex: { data: { id: "x" } } } }] })[0].change1h;
  assert.equal(v("0"), null);
  assert.equal(v("0.0"), null);
  assert.equal(v("-3.2"), -3.2);
  assert.equal(v(undefined), null);
});

test("v0.5.3: the 1 h change is not shown for a main pool younger than an hour", () => {
  const young = buildVerdict({ info: goodInfo(), pools: [pool({ createdAt: new Date(NOW - 10 * 60_000).toISOString(), change1h: 0.04 })], now: NOW });
  assert.equal(young.market.change1h, null);
  const old = buildVerdict({ info: goodInfo(), pools: [pool({ createdAt: new Date(NOW - 3 * 3600_000).toISOString(), change1h: 4.2 })], now: NOW });
  assert.equal(old.market.change1h, 4.2);
});

test("v0.5.3: hiding the 1 h change on a young pool is display-only; a 10-minute-old pool down 95% is still dead", () => {
  const i = { ...goodInfo(), gtScore: 57 };
  const young = pool({ createdAt: new Date(NOW - 10 * 60_000).toISOString(), reserveUsd: 20_000, change1h: -95, tx: { h1: { buys: 40, sells: 50 } } });
  const v = buildVerdict({ info: i, pools: [young], now: NOW });
  assert.equal(v.market.change1h, null); // not shown
  assert.equal(v.market.change1hRaw, -95); // kept for checks
  for (const id of ["sells", "score"]) assert.ok(!v.lines.some((l) => l.id === id), id + " is left out because the pool is treated as pulled");
});
