import test from "node:test";
import assert from "node:assert/strict";
import { newState, evaluatePool, holderOutflow, DEFAULTS } from "../src/signals.js";

const MIN = 60_000;
const SOL = "So11111111111111111111111111111111111111112";

function snap(t, o = {}) {
  return {
    pool: "POOL1",
    ts: t * MIN,
    quoteMint: SOL,
    quoteBal: 100,
    baseBal: 1_000_000,
    reserveUsd: 20_000,
    quoteLiqUsd: 10_000,
    pool: "POOL1",
    tx: { m5: { buys: 10, sells: 10 }, m15: { buys: 30, sells: 30 } },
    sellVol: { m5: 500, m15: 1500 },
    buyVol: { m5: 500, m15: 1500 },
    graduated: false,
    migratedTo: null,
    ...o,
  };
}

function run(snaps, cfg) {
  let st = newState();
  const all = [];
  for (const s of snaps) {
    const r = evaluatePool(st, s, cfg);
    st = r.state;
    for (const a of r.alerts) all.push({ ...a, at: s ? s.ts / MIN : null });
  }
  return { alerts: all, state: st };
}

test("a confirmed partial liquidity drop alerts once", () => {
  const { alerts } = run([snap(0), snap(1), snap(2, { quoteBal: 60 }), snap(3, { quoteBal: 58 })]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "liquidity_drop");
  assert.equal(alerts[0].at, 3);
  assert.match(alerts[0].body, /4\d%|42%|40%/);
});

test("USD reserve falling because SOL price fell does not alert", () => {
  const { alerts } = run([snap(0), snap(1), snap(2, { reserveUsd: 11_000 }), snap(3, { reserveUsd: 10_000 })]);
  assert.deepEqual(alerts, []);
});

test("a one-tick blip that recovers does not alert", () => {
  const { alerts } = run([snap(0), snap(1, { quoteBal: 55 }), snap(2), snap(3)]);
  assert.deepEqual(alerts, []);
});

test("a failed read (null) is a gap, not a zero", () => {
  const { alerts } = run([snap(0), snap(1), null, null, snap(4)]);
  assert.deepEqual(alerts, []);
});

test("a null between two low ticks does not reset or double count the confirmation", () => {
  const { alerts } = run([snap(0), snap(1, { quoteBal: 60 }), null, snap(3, { quoteBal: 60 })]);
  assert.equal(alerts.length, 1);
});

test("pump.fun graduation emptying the old pool reports a migration, not a liquidity drop", () => {
  const dest = "DEST111";
  const { alerts, state } = run([
    snap(0),
    snap(1),
    snap(2, { quoteBal: 0.2, graduated: true, migratedTo: dest }),
    snap(3, { quoteBal: 0.2, graduated: true, migratedTo: dest }),
    snap(4, { quoteBal: 0.1, graduated: true, migratedTo: dest }),
  ]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "migrated");
  assert.equal(alerts[0].data.to, dest);
  assert.equal(state.retired, true);
});

test("dust pools do not alert on liquidity noise", () => {
  const { alerts } = run([snap(0, { reserveUsd: 20, quoteLiqUsd: 10 }), snap(1, { reserveUsd: 20, quoteLiqUsd: 10 }), snap(2, { quoteBal: 20, reserveUsd: 4, quoteLiqUsd: 2 }), snap(3, { quoteBal: 20, reserveUsd: 4, quoteLiqUsd: 2 })]);
  assert.deepEqual(alerts, []);
});

test("a bonding-curve pool with ~zero quote balance never alerts on liquidity", () => {
  const curve = { quoteBal: 1e-9, quoteLiqUsd: 5e-8, reserveUsd: 8000 };
  const { alerts } = run([snap(0, curve), snap(1, curve), snap(2, { ...curve, quoteBal: 0, quoteLiqUsd: 0 }), snap(3, { ...curve, quoteBal: 0, quoteLiqUsd: 0 })]);
  assert.deepEqual(alerts, []);
});

test("a bonding-curve token graduating reports the new pool even though no balance dropped", () => {
  const curve = { quoteBal: 1e-9, quoteLiqUsd: 5e-8, reserveUsd: 8000 };
  const { alerts, state } = run([snap(0, curve), snap(1, { ...curve, graduated: true, migratedTo: "DEST222" })]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "migrated");
  assert.equal(alerts[0].data.to, "DEST222");
  assert.equal(state.retired, true);
});

test("a pool that lists itself as the migration destination is not retired", () => {
  const { alerts } = run([snap(0), snap(1, { graduated: true, migratedTo: "POOL1" })]);
  assert.deepEqual(alerts, []);
});

test("a changed quote token is not compared against the old balance", () => {
  const { alerts } = run([snap(0), snap(1), snap(2, { quoteMint: "USDCmint", quoteBal: 5 }), snap(3, { quoteMint: "USDCmint", quoteBal: 5 })]);
  assert.deepEqual(alerts, []);
});

test("cooldown: a sustained drop alerts once per half hour, then again", () => {
  const snaps = [snap(0), snap(1)];
  for (let t = 2; t <= 40; t++) snaps.push(snap(t, { quoteBal: 50 }));
  // the drop persists but the reference window (15 min) forgets the old high, so extend with a second real drop
  for (let t = 41; t <= 45; t++) snaps.push(snap(t, { quoteBal: 20 }));
  const { alerts } = run(snaps);
  assert.equal(alerts.filter((a) => a.kind === "liquidity_drop").length, 2);
  assert.ok(alerts[1].at - alerts[0].at >= 30);
});

test("a second, bigger drop inside the cooldown does not alert again", () => {
  const { alerts } = run([snap(0), snap(1), snap(2, { quoteBal: 60 }), snap(3, { quoteBal: 58 }), snap(4, { quoteBal: 30 }), snap(5, { quoteBal: 25 })]);
  assert.equal(alerts.length, 1);
});

test("sell-pressure spike alerts when sells dominate with real volume", () => {
  const heavy = { tx: { m5: { buys: 5, sells: 40 }, m15: { buys: 15, sells: 70 } }, sellVol: { m5: 3000, m15: 6000 }, buyVol: { m5: 300, m15: 1200 } };
  const { alerts } = run([snap(0), snap(1, heavy), snap(2, heavy)]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "sell_pressure");
});

test("balanced selling does not alert", () => {
  const { alerts } = run([snap(0), snap(1), snap(2), snap(3)]);
  assert.deepEqual(alerts, []);
});

test("sell dominance on a handful of trades does not alert", () => {
  const thin = { tx: { m5: { buys: 0, sells: 4 }, m15: { buys: 1, sells: 6 } }, sellVol: { m5: 80, m15: 120 }, buyVol: { m5: 0, m15: 5 } };
  const { alerts } = run([snap(0), snap(1, thin), snap(2, thin)]);
  assert.deepEqual(alerts, []);
});

const H = (pcts) => pcts.map((p, i) => ({ rank: i + 1, address: "W" + i, pct: p }));

test("top holders unloading a big share of their bag alerts", () => {
  const before = H([20, 10, 8, 6, 5, 4, 3, 3, 2, 2]);
  const after = H([12, 6, 5, 4, 3, 3, 2, 2, 2, 1.5]);
  const r = holderOutflow(before, after);
  assert.equal(r.kind, "holder_outflow");
});

test("holders rotating wallets (same total) does not alert", () => {
  const before = H([20, 10, 8, 6, 5, 4, 3, 3, 2, 2]);
  const after = [{ rank: 1, address: "NEW", pct: 20 }, ...H([10, 8, 6, 5, 4, 3, 3, 2, 2]).map((h, i) => ({ ...h, rank: i + 2, address: "X" + i }))];
  assert.equal(holderOutflow(before, after), null);
});

test("tiny holder changes do not alert", () => {
  const before = H([20, 10, 8, 6, 5, 4, 3, 3, 2, 2]);
  const after = H([19.5, 10, 8, 6, 5, 4, 3, 3, 2, 2]);
  assert.equal(holderOutflow(before, after), null);
});

test("holder lists that are missing or short do not alert", () => {
  assert.equal(holderOutflow(null, H([20])), null);
  assert.equal(holderOutflow(H([20, 10, 8, 6, 5, 4, 3, 3, 2, 2]), null), null);
  assert.equal(holderOutflow(H([20, 10]), H([1, 1])), null);
});

test("defaults are exported for the README", () => {
  assert.ok(DEFAULTS.liqDropPct > 0 && DEFAULTS.cooldownMs > 0);
});

test("real graduated pump.fun pool shape (recorded) reads as a migration, never a rug", async () => {
  const { readFileSync } = await import("node:fs");
  const { poolSnapshot } = await import("../src/normalize.js");
  const res = JSON.parse(readFileSync(new URL("./fixtures/live/graduated_pump_pool.json", import.meta.url), "utf8"));
  const after = poolSnapshot(res, 120_000);
  assert.equal(after.graduated, true);
  assert.ok(after.migratedTo && after.migratedTo !== after.pool);
  // Earlier read of the same curve, still filling: the quote balance then falling to zero is what graduation looks like.
  const before = { ...after, ts: 0, graduated: false, migratedTo: null, quoteBal: after.quoteBal, quoteLiqUsd: after.quoteLiqUsd };
  const { alerts, state } = run([before, after]);
  assert.deepEqual(alerts.map((a) => a.kind), ["migrated"]);
  assert.equal(state.retired, true);
});

test("a near-total pull says liquidity was pulled and that selling may not be possible, a partial drop does not", () => {
  const pulled = run([snap(0), snap(1), snap(2, { quoteBal: 0.5 }), snap(3, { quoteBal: 0.4 })]).alerts[0];
  assert.equal(pulled.title, "Liquidity was pulled");
  assert.match(pulled.body, /selling may not be possible/i);
  assert.ok(pulled.data.dropPct >= 95);
  const partial = run([snap(0), snap(1), snap(2, { quoteBal: 60 }), snap(3, { quoteBal: 58 })]).alerts[0];
  assert.equal(partial.title, "Liquidity is leaving");
  assert.doesNotMatch(partial.body, /may not be possible/i);
});

// A pool drained slowly (under 30% per 15 minutes, so the window rule never fires) still ends with an alert once most
// of the liquidity seen since watching began is gone.
test("a slow drain past the 15-minute window alerts once when most liquidity since watching is gone", () => {
  const snaps = [];
  let bal = 100;
  for (let t = 0; t <= 240; t++) { snaps.push(snap(t, { quoteBal: bal, quoteLiqUsd: bal * 100 })); bal *= 0.985; }
  const { alerts } = run(snaps);
  const gone = alerts.filter((a) => a.kind === "liquidity_gone");
  assert.equal(alerts.filter((a) => a.kind === "liquidity_drop").length, 0, "the window rule never sees 30% in 15 minutes");
  assert.equal(gone.length, 1);
  assert.match(gone[0].title, /gone/);
  assert.match(gone[0].body, /since you started watching/);
});

test("the since-watching rule does not fire on a pool that started near empty", () => {
  const { alerts } = run(Array.from({ length: 40 }, (_, t) => snap(t, { quoteBal: t < 5 ? 1 : 0.01, quoteLiqUsd: t < 5 ? 100 : 1, reserveUsd: 200 })));
  assert.equal(alerts.filter((a) => a.kind === "liquidity_gone").length, 0);
});

test("the since-watching rule needs two reads below the line (a one-tick blip does not alert)", () => {
  const s = Array.from({ length: 10 }, (_, t) => snap(t));
  s[5] = snap(5, { quoteBal: 2, quoteLiqUsd: 200 });
  assert.equal(run(s).alerts.filter((a) => a.kind === "liquidity_gone").length, 0);
});

test("a fast pull alerts as liquidity_drop and is not repeated as liquidity_gone", () => {
  const s = [snap(0), snap(1), snap(2, { quoteBal: 1, quoteLiqUsd: 100 }), snap(3, { quoteBal: 1, quoteLiqUsd: 100 }), snap(4, { quoteBal: 1, quoteLiqUsd: 100 })];
  const { alerts } = run(s);
  assert.equal(alerts.filter((a) => a.kind === "liquidity_drop").length, 1);
  assert.equal(alerts.filter((a) => a.kind === "liquidity_gone").length, 0);
});

test("a graduated pool emptying slowly is not reported as liquidity gone", () => {
  const snaps = [];
  let bal = 100;
  for (let t = 0; t <= 240; t++) { snaps.push(snap(t, { quoteBal: bal, quoteLiqUsd: bal * 100, graduated: t > 150 })); bal *= 0.985; }
  assert.equal(run(snaps).alerts.filter((a) => a.kind === "liquidity_gone").length, 0);
});

test("a partial drop earlier does not silence the later 'liquidity gone' alert", () => {
  const s = [snap(0), snap(1), snap(2, { quoteBal: 60, quoteLiqUsd: 6000 }), snap(3, { quoteBal: 58, quoteLiqUsd: 5800 })];
  let bal = 58;
  for (let t = 4; t <= 300; t++) { s.push(snap(t, { quoteBal: bal, quoteLiqUsd: bal * 100 })); bal *= 0.985; }
  const { alerts } = run(s);
  assert.ok(alerts.filter((a) => a.kind === "liquidity_drop").length >= 1);
  assert.equal(alerts.filter((a) => a.kind === "liquidity_gone").length, 1);
});

test("a bad read (NaN balance or missing USD) never lowers or erases the peak", () => {
  const s = [snap(0), snap(1, { quoteBal: NaN }), snap(2, { quoteLiqUsd: undefined }), snap(3, { quoteBal: 2, quoteLiqUsd: 200 }), snap(4, { quoteBal: 2, quoteLiqUsd: 200 })];
  const { state } = run(s);
  assert.equal(state.peaks[SOL].quoteBal, 100);
  assert.equal(state.peaks[SOL].quoteLiqUsd, 10_000);
});
