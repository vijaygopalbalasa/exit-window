import test from "node:test";
import assert from "node:assert/strict";
import { budgeted } from "../src/budget.js";

function mk() {
  const counts = new Map();
  const store = { async bumpUsage(bucket) { counts.set(bucket, (counts.get(bucket) || 0) + 1); return counts.get(bucket); } };
  let calls = 0;
  const cg = { async get() { calls++; return { ok: true, status: 200, json: {} }; } };
  return { store, cg, calls: () => calls };
}
const DAY1 = Date.parse("2026-12-10T10:00:00Z");

test("calls pass through until the daily cap, then are refused without reaching CoinGecko", async () => {
  const { store, cg, calls } = mk();
  const b = budgeted({ cg, store, bucket: "verdict", cap: 3, now: () => DAY1 });
  for (let i = 0; i < 3; i++) assert.equal((await b.get("/x")).ok, true);
  const over = await b.get("/x");
  assert.equal(over.ok, false);
  assert.equal(over.status, 429);
  assert.equal(calls(), 3);
});

test("the count resets on the next UTC day", async () => {
  const { store, cg } = mk();
  let t = DAY1;
  const b = budgeted({ cg, store, bucket: "verdict", cap: 1, now: () => t });
  assert.equal((await b.get("/x")).ok, true);
  assert.equal((await b.get("/x")).ok, false);
  t += 24 * 3_600_000;
  assert.equal((await b.get("/x")).ok, true);
});

test("verdict and watcher budgets are separate buckets", async () => {
  const { store, cg } = mk();
  const v = budgeted({ cg, store, bucket: "verdict", cap: 1, now: () => DAY1 });
  const w = budgeted({ cg, store, bucket: "watch", cap: 1, now: () => DAY1 });
  assert.equal((await v.get("/x")).ok, true);
  assert.equal((await v.get("/x")).ok, false);
  assert.equal((await w.get("/x")).ok, true);
});

test("if the counter itself fails the call is still allowed (a broken meter must not stop alerts)", async () => {
  const { cg } = mk();
  const store = { async bumpUsage() { throw new Error("d1 down"); } };
  const b = budgeted({ cg, store, bucket: "watch", cap: 1, now: () => DAY1 });
  assert.equal((await b.get("/x")).ok, true);
});
