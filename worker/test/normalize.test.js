import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poolSnapshot, parseInfo } from "../src/normalize.js";

const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));

test("poolSnapshot reads balances, sells and net flow from a pools/multi resource", () => {
  const s = poolSnapshot(fx("pools_multi.json").data[0], 1_000_000);
  assert.equal(s.pool, "HUN4vy89LqLHWjqt4pLH9rhp5vDUJsAFVA5zhxRo15fV");
  assert.equal(s.ts, 1_000_000);
  assert.equal(s.quoteBal, 0.09004793);
  assert.equal(s.baseBal, 157792865.416834);
  assert.equal(s.reserveUsd, 6838.7966);
  assert.equal(s.quoteMint, "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh");
  assert.equal(s.tx.m5.sells, 44);
  assert.equal(s.tx.m15.buys, 175);
  assert.equal(s.sellVol.m15, 4270.3527692901);
  assert.equal(s.buyVol.m15, 4920.9217263839);
  assert.equal(s.migratedTo, null);
  assert.equal(s.graduated, false);
});

test("poolSnapshot returns null for a resource with missing balances (never zero)", () => {
  const r = fx("pools_multi.json").data[0];
  delete r.attributes.quote_token_balance;
  assert.equal(poolSnapshot(r, 1), null);
  assert.equal(poolSnapshot(null, 1), null);
  assert.equal(poolSnapshot({ attributes: {} }, 1), null);
});

test("parseInfo maps authorities, honeypot, concentration and score", () => {
  const i = parseInfo(fx("token_info.json"));
  assert.equal(i.mintAuthority, false);
  assert.equal(i.freezeAuthority, false);
  assert.equal(i.honeypot, "unknown");
  assert.equal(i.top10Pct, 32.9547);
  assert.equal(i.gtScore, 72.74778837438193);
  assert.equal(i.devHoldingPct, 10.72);
  assert.equal(i.symbol, "WOJAK");
});

test("parseInfo keeps unknown authority as null, not false", () => {
  const f = fx("token_info.json");
  f.data.attributes.mint_authority = "unknown";
  delete f.data.attributes.holders;
  const i = parseInfo(f);
  assert.equal(i.mintAuthority, null);
  assert.equal(i.top10Pct, null);
});

test("live pools/multi with composition: AMM pool has real quote liquidity, bonding curve pool does not", () => {
  const j = fx("live/pools_multi_composition.json");
  const curve = poolSnapshot(j.data[0], 1);
  const amm = poolSnapshot(j.data[1], 1);
  assert.equal(curve.dex, "pump-fun");
  assert.ok(curve.quoteLiqUsd < 1);
  assert.equal(amm.dex, "pumpswap");
  assert.ok(amm.quoteLiqUsd > 10_000);
  assert.equal(amm.quoteBal, 285.39193454);
});
