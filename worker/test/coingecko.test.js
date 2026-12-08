import test from "node:test";
import assert from "node:assert/strict";
import { makeCg } from "../src/coingecko.js";
import { MULTI_QUERY } from "../src/watcher.js";

const MINT = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";

function mk(key = "SECRETKEY") {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => ({ data: [] }) }; };
  return { cg: makeCg({ key, fetchFn }), calls };
}

test("allowed solana onchain paths go to the pro host with the key header", async () => {
  const { cg, calls } = mk();
  for (const p of ["/onchain/networks/solana/tokens/" + MINT + "/info", "/onchain/networks/solana/tokens/" + MINT + "/pools", "/onchain/networks/solana/tokens/" + MINT + "/top_holders?holders=10", "/onchain/networks/solana/pools/multi/" + MINT + "," + MINT, "/onchain/networks/solana/new_pools?page=1"]) {
    assert.equal((await cg.get(p)).ok, true, p);
  }
  assert.ok(calls.every((c) => c.url.startsWith("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/")));
  assert.equal(calls[0].init.headers["x-cg-pro-api-key"], "SECRETKEY");
});

test("anything else is refused before a request is made", async () => {
  const { cg, calls } = mk();
  for (const p of ["/coins/list", "/onchain/networks/eth/tokens/" + MINT + "/info", "/onchain/networks/solana/tokens/short/info", "/../x", "/onchain/networks/solana/tokens/" + MINT + "/info/../../x", "https://evil.example/x"]) {
    assert.equal((await cg.get(p)).status, 400, p);
  }
  assert.equal(calls.length, 0);
});

test("host and header are configurable for a different plan", async () => {
  const calls = [];
  const cg = makeCg({ base: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key", key: "K", fetchFn: async (u, i) => { calls.push({ u, i }); return { ok: true, status: 200, json: async () => ({}) }; } });
  await cg.get("/onchain/networks/solana/new_pools");
  assert.equal(calls[0].u, "https://api.coingecko.com/api/v3/onchain/networks/solana/new_pools");
  assert.equal(calls[0].i.headers["x-cg-demo-api-key"], "K");
});

test("a network error or non-200 is a failed read, not a throw", async () => {
  const bad = makeCg({ key: "k", fetchFn: async () => { throw new Error("boom"); } });
  assert.equal((await bad.get("/onchain/networks/solana/new_pools")).ok, false);
  const r429 = makeCg({ key: "k", fetchFn: async () => ({ ok: false, status: 429, json: async () => ({}) }) });
  assert.equal((await r429.get("/onchain/networks/solana/new_pools")).status, 429);
});

test("the exact multi-pool path the watcher builds is allowed", async () => {
  const { cg, calls } = mk();
  const addrs = Array.from({ length: 30 }, () => MINT).join(",");
  assert.equal((await cg.get("/onchain/networks/solana/pools/multi/" + addrs + MULTI_QUERY)).ok, true);
  assert.equal(calls.length, 1);
});

test("the OHLCV path for a pool is allowed, other pool paths are not", async () => {
  const calls = [];
  const cg = makeCg({ key: "k", fetchFn: async (u) => { calls.push(u); return { ok: true, status: 200, json: async () => ({}) }; } });
  const pool = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  assert.equal((await cg.get("/onchain/networks/solana/pools/" + pool + "/ohlcv/minute?aggregate=5&limit=36")).ok, true);
  assert.equal((await cg.get("/onchain/networks/solana/pools/" + pool + "/trades")).status, 400);
  assert.equal((await cg.get("/onchain/networks/solana/pools/" + pool + "/ohlcv/minute?aggregate=5&limit=36&x=../")).status, 400);
});
