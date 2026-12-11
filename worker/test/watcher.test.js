import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tick } from "../src/watcher.js";

const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));
const POOL = "HUN4vy89LqLHWjqt4pLH9rhp5vDUJsAFVA5zhxRo15fV";
const MINT = "HQxsNzxryyZTCGXeVRqc1udXXYgDRHssk19VZWQBS5pS";

function fakeStore(devices = [{ address: "A1", fcmToken: "tokA" }]) {
  const state = new Map();
  const s = {
    state,
    repointed: [],
    droppedTokens: [],
    holders: new Map(),
    async watchedPools() { return s.pools ?? [{ pool: POOL, mint: MINT, devices }]; },
    async getState(p) { return state.get(p) ?? null; },
    async putState(p, v) { state.set(p, v); },
    async repoint(from, to) { s.repointed.push([from, to]); },
    async dropToken(t) { s.droppedTokens.push(t); },
    async getHolders(m) { return s.holders.get(m) ?? null; },
    async putHolders(m, h) { s.holders.set(m, h); },
  };
  return s;
}

function poolsResponse(quoteBal, extra = {}) {
  const j = fx("pools_multi.json");
  j.data[0].attributes.quote_token_balance = String(quoteBal);
  Object.assign(j.data[0].attributes, extra);
  return j;
}

function fakeCg(responses) {
  const calls = [];
  return {
    calls,
    async get(path) {
      calls.push(path);
      const r = responses.shift();
      if (r === "fail") return { ok: false, status: 429, json: null };
      return { ok: true, status: 200, json: r };
    },
  };
}

const fakePush = () => {
  const sent = [];
  return { sent, async send(token, msg) { sent.push({ token, ...msg }); return { ok: true }; } };
};

test("a confirmed liquidity drop pushes once to every device watching the pool", async () => {
  const store = fakeStore([{ address: "A1", fcmToken: "tokA" }, { address: "A2", fcmToken: "tokB" }]);
  const push = fakePush();
  const cg = fakeCg([poolsResponse(100), poolsResponse(100), poolsResponse(55), poolsResponse(54), poolsResponse(54)]);
  let t = 0;
  for (let i = 0; i < 5; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(push.sent.length, 2);
  assert.deepEqual(push.sent.map((m) => m.token).sort(), ["tokA", "tokB"]);
  assert.equal(push.sent[0].data.kind, "liquidity_drop");
  assert.equal(push.sent[0].data.mint, MINT);
});

test("every raised alert is written to the alert log with how many phones it went to", async () => {
  const store = fakeStore([{ address: "A1", fcmToken: "tokA" }, { address: "A2", fcmToken: "tokB" }]);
  store.logged = [];
  store.logAlert = async (a) => { store.logged.push(a); };
  const push = fakePush();
  const cg = fakeCg([poolsResponse(100), poolsResponse(100), poolsResponse(55), poolsResponse(54), poolsResponse(54)]);
  let t = 0;
  for (let i = 0; i < 5; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(store.logged.length, 1);
  assert.equal(store.logged[0].kind, "liquidity_drop");
  assert.equal(store.logged[0].mint, MINT);
  assert.equal(store.logged[0].pool, POOL);
  assert.match(store.logged[0].body, /^2 device\(s\): /);
});

test("a failing alert log never blocks the push", async () => {
  const store = fakeStore();
  store.logAlert = async () => { throw new Error("db down"); };
  const push = fakePush();
  const cg = fakeCg([poolsResponse(100), poolsResponse(100), poolsResponse(55), poolsResponse(54), poolsResponse(54)]);
  let t = 0;
  for (let i = 0; i < 5; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(push.sent.length, 1);
});

test("a failed CoinGecko read is a gap, not an alert", async () => {
  const store = fakeStore();
  const push = fakePush();
  const cg = fakeCg([poolsResponse(100), "fail", "fail", poolsResponse(100)]);
  let t = 0;
  for (let i = 0; i < 4; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(push.sent.length, 0);
});

test("pools are fetched in batches of 30 addresses", async () => {
  const store = fakeStore();
  store.pools = Array.from({ length: 65 }, (_, i) => ({ pool: "P" + i, mint: "M" + i, devices: [{ address: "A", fcmToken: "t" }] }));
  const cg = fakeCg([{ data: [] }, { data: [] }, { data: [] }]);
  await tick({ store, cg, push: fakePush(), now: 1 });
  assert.equal(cg.calls.length, 3);
  assert.ok(cg.calls[0].split("/multi/")[1].split(",").length === 30);
});

test("a graduated pool is re-pointed to its destination pool and tells the device", async () => {
  const store = fakeStore();
  const push = fakePush();
  const grad = { launchpad_details: { completed: true, migrated_destination_pool_address: "DEST111" } };
  const cg = fakeCg([poolsResponse(100), poolsResponse(100), poolsResponse(0.1, grad)]);
  let t = 0;
  for (let i = 0; i < 3; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.deepEqual(store.repointed, [[POOL, "DEST111"]]);
  assert.equal(push.sent.length, 1);
  assert.equal(push.sent[0].data.kind, "migrated");
});

test("a token the push service reports as unregistered is dropped", async () => {
  const store = fakeStore();
  const push = { sent: [], async send() { return { ok: false, unregistered: true }; } };
  const cg = fakeCg([poolsResponse(100), poolsResponse(100), poolsResponse(50), poolsResponse(50)]);
  let t = 0;
  for (let i = 0; i < 4; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.deepEqual(store.droppedTokens, ["tokA"]);
});

test("holder check pushes when the top 10 unload, and stores the first read silently", async () => {
  const store = fakeStore();
  const push = fakePush();
  const mk = (pcts) => ({ data: { attributes: { holders: pcts.map((p, i) => ({ rank: i + 1, address: "W" + i, percentage: String(p) })) } } });
  const cg = fakeCg([
    poolsResponse(100), mk([20, 10, 8, 6, 5, 4, 3, 3, 2, 2]),
    poolsResponse(100), mk([10, 6, 5, 4, 3, 3, 2, 2, 2, 1.5]),
  ]);
  await tick({ store, cg, push, now: 60_000, holders: true });
  assert.equal(push.sent.length, 0);
  await tick({ store, cg, push, now: 120_000, holders: true });
  assert.equal(push.sent.length, 1);
  assert.equal(push.sent[0].data.kind, "holder_outflow");
});

test("a pool that vanishes from the API for three reads is re-pointed to the token's deepest pool", async () => {
  const store = fakeStore();
  const push = fakePush();
  const cg = fakeCg([{ data: [] }, { data: [] }, { data: [] }, fx("token_pools.json")]);
  let t = 0;
  for (let i = 0; i < 3; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(store.repointed.length, 1);
  assert.equal(store.repointed[0][0], POOL);
  assert.notEqual(store.repointed[0][1], POOL);
  assert.equal(push.sent.length, 1);
  assert.equal(push.sent[0].data.kind, "migrated");
  assert.ok(cg.calls[3].includes("/tokens/" + MINT + "/pools"));
});

test("failed reads never count as a vanished pool", async () => {
  const store = fakeStore();
  const push = fakePush();
  const cg = fakeCg(["fail", "fail", "fail", "fail"]);
  let t = 0;
  for (let i = 0; i < 4; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(store.repointed.length, 0);
  assert.equal(cg.calls.length, 4);
});

test("a pool that comes back resets the vanished counter", async () => {
  const store = fakeStore();
  const push = fakePush();
  const cg = fakeCg([{ data: [] }, { data: [] }, poolsResponse(100), { data: [] }, { data: [] }]);
  let t = 0;
  for (let i = 0; i < 5; i++) await tick({ store, cg, push, now: (t += 60_000) });
  assert.equal(store.repointed.length, 0);
});

test("fastOnly polls just the pools that a Seeker holder watches, and skips the holder check", async () => {
  const store = fakeStore();
  store.pools = [
    { pool: POOL, mint: MINT, devices: [{ address: "A1", fcmToken: "tokA", sgt: true }] },
    { pool: "OtherPool11111111111111111111111111111111111", mint: "OtherMint1111111111111111111111111111111111", devices: [{ address: "A2", fcmToken: "tokB", sgt: false }] },
  ];
  const urls = [];
  const cg = { async get(p) { urls.push(p); return { ok: true, status: 200, json: { data: [] } }; } };
  await tick({ store, cg, push: { send: async () => ({ ok: true }) }, now: 1, holders: true, fastOnly: true });
  const multi = urls.filter((u) => u.includes("/pools/multi/"));
  assert.equal(multi.length, 1);
  assert.ok(multi[0].includes(POOL));
  assert.ok(!multi[0].includes("OtherPool"));
  assert.equal(urls.filter((u) => u.includes("top_holders")).length, 0);
});
