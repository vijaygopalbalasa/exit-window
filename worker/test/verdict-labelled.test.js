import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildVerdict } from "../src/verdict.js";

// Real CoinGecko data recorded on one day. "good" = established tokens that must never read as high risk.
// "bad" = tokens with almost no liquidity left (several at $0 after heavy volume) that must read as high risk.
const set = JSON.parse(readFileSync(new URL("./fixtures/labelled.json", import.meta.url), "utf8"));
const NOW = set.recordedAt;

for (const [name, d] of Object.entries(set.good)) {
  test("established token " + name + " is not red", () => {
    const v = buildVerdict({ info: d.info, pools: d.pools, now: NOW });
    assert.notEqual(v.level, "bad", name + " came out: " + v.checks.filter((l) => l.level === "bad").map((l) => l.text).join(" / "));
  });
}
for (const [name, d] of Object.entries(set.bad)) {
  test("drained or thin token " + name + " is red", () => {
    const v = buildVerdict({ info: d.info, pools: d.pools, now: NOW });
    assert.equal(v.level, "bad");
  });
}

test("an established issuer's mint and freeze authority is explained, not flagged red", () => {
  const usdc = set.good.USDC;
  const v = buildVerdict({ info: usdc.info, pools: usdc.pools, now: NOW });
  const mint = v.checks.find((l) => l.id === "mint");
  assert.equal(mint.level, "note");
  assert.match(mint.text, /issuer/i);
});

test("the same authority on a young token with thin liquidity stays red", () => {
  const info = { ...set.good.USDC.info, mint: "NotOnTheAllowlist1111111111111111111111111" };
  const pools = [{ address: "P", createdAt: new Date(NOW - 2 * 86_400_000).toISOString(), reserveUsd: 3000, quoteLiqUsd: 1500, tx: { h1: { buys: 5, sells: 5 } } }];
  const v = buildVerdict({ info, pools, now: NOW });
  assert.equal(v.checks.find((l) => l.id === "mint").level, "bad");
  assert.equal(v.level, "bad");
});

const OLD = (o = {}) => ({ address: "OLD", createdAt: new Date(NOW - 400 * 86_400_000).toISOString(), reserveUsd: 5_000_000, quoteLiqUsd: 2_500_000, tx: { h1: { buys: 300, sells: 250 } }, ...o });
const base = () => ({ ...set.good.JUP.info, mint: "NotOnTheAllowlist1111111111111111111111111", mintAuthority: true, freezeAuthority: false, gtScore: 80, top10Pct: 20, honeypot: "no" });

test("an old, deep pool with a live mint authority on a non-allowlisted token is not green", () => {
  const v = buildVerdict({ info: base(), pools: [OLD()], now: NOW });
  assert.notEqual(v.level, "ok");
  assert.equal(v.checks.find((l) => l.id === "mint").level, "warn");
});

test("a live mint authority on a fresh or thin non-allowlisted token is red", () => {
  const fresh = OLD({ createdAt: new Date(NOW - 3_600_000).toISOString() });
  assert.equal(buildVerdict({ info: base(), pools: [fresh], now: NOW }).checks.find((l) => l.id === "mint").level, "bad");
  const thin = OLD({ quoteLiqUsd: 5000, reserveUsd: 10_000 });
  assert.equal(buildVerdict({ info: base(), pools: [thin], now: NOW }).checks.find((l) => l.id === "mint").level, "bad");
});

test("allowlisted issuers say why the authority is normal, in plain words", () => {
  const usdc = { ...base(), mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", freezeAuthority: true };
  const v = buildVerdict({ info: usdc, pools: [OLD()], now: NOW });
  assert.match(v.checks.find((l) => l.id === "freeze").text, /Circle can freeze USDC by design/);
  assert.equal(v.checks.find((l) => l.id === "freeze").level, "note");
});

test("a fresh pool cannot fake the allowlist: same shape, other mint, stays red", () => {
  const fake = { ...base(), mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt2v", freezeAuthority: true };
  const v = buildVerdict({ info: fake, pools: [OLD({ createdAt: new Date(NOW - 3_600_000).toISOString() })], now: NOW });
  assert.equal(v.checks.find((l) => l.id === "freeze").level, "bad");
});

test("missing or non-finite GT Score means not established", () => {
  for (const gt of [null, undefined, NaN]) {
    const v = buildVerdict({ info: { ...base(), mintAuthority: false, gtScore: gt, top10Pct: 60 }, pools: [OLD()], now: NOW });
    assert.equal(v.checks.find((l) => l.id === "holders").level, "bad", String(gt));
  }
});

test("liquidity counts the quote side: a huge USD reserve with almost no quote liquidity is not deep", () => {
  const spoof = OLD({ reserveUsd: 9_900_000_000, quoteLiqUsd: 800 });
  const v = buildVerdict({ info: { ...base(), mintAuthority: false }, pools: [spoof], now: NOW });
  assert.equal(v.checks.find((l) => l.id === "liquidity").level, "bad");
  assert.equal(v.level, "bad");
});

test("liquidity that could not be confirmed on the quote side says so", () => {
  const v = buildVerdict({ info: { ...base(), mintAuthority: false }, pools: [OLD({ quoteLiqUsd: null })], now: NOW });
  assert.equal(v.checks.find((l) => l.id === "liquidity").level, "unknown");
});

test("holder concentration of 90 percent or more stays red even for an established token", () => {
  const v = buildVerdict({ info: { ...base(), mintAuthority: false, top10Pct: 92 }, pools: [OLD()], now: NOW });
  assert.equal(v.checks.find((l) => l.id === "holders").level, "bad");
  assert.equal(v.level, "bad");
});
