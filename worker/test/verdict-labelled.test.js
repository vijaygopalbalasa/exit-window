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
    assert.notEqual(v.level, "bad", name + " came out: " + v.lines.filter((l) => l.level === "bad").map((l) => l.text).join(" / "));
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
  const mint = v.lines.find((l) => l.id === "mint");
  assert.equal(mint.level, "note");
  assert.match(mint.text, /issuer/i);
});

test("the same authority on a young token with thin liquidity stays red", () => {
  const info = { ...set.good.USDC.info };
  const pools = [{ address: "P", createdAt: new Date(NOW - 2 * 86_400_000).toISOString(), reserveUsd: 3000, tx: { h1: { buys: 5, sells: 5 } } }];
  const v = buildVerdict({ info, pools, now: NOW });
  assert.equal(v.lines.find((l) => l.id === "mint").level, "bad");
  assert.equal(v.level, "bad");
});
