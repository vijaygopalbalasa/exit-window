import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseInfo } from "../src/normalize.js";
import { buildVerdict, parseTokenPools } from "../src/verdict.js";

const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));
const NOW = Date.parse("2026-12-09T12:00:00Z");

const goodInfo = () => ({ ...parseInfo(fx("token_info.json")), top10Pct: 15, honeypot: "no" });
const pool = (o = {}) => ({ address: "P", createdAt: "2026-11-01T00:00:00Z", reserveUsd: 250_000, tx: { h1: { buys: 400, sells: 380 } }, ...o, quoteLiqUsd: o.quoteLiqUsd !== undefined ? o.quoteLiqUsd : (o.reserveUsd ?? 250_000) / 2 });
const line = (v, id) => v.lines.find((l) => l.id === id);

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
