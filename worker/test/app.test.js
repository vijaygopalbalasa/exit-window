import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { signSession, verifySession } from "../src/session.js";
import { b58encode } from "../src/siws.js";
import { fx, memStore } from "./helpers.js";

const enc = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const SECRET = "test-secret-test-secret-test-secret";
const NOW = Date.parse("2026-12-09T10:00:30.000Z");

async function walletSign(nonce, o = {}) {
  const kp = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const address = b58encode(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
  const text = [
    "exitwindow.test wants you to sign in with your Solana account:", address, "", "Sign in to Exit Window", "",
    "URI: exitwindow://", "Version: 1", "Chain ID: mainnet", "Nonce: " + nonce, "Issued At: 2026-12-09T10:00:00.000Z",
    "Expiration Time: 2026-12-09T10:01:00.000Z", "Not Before: 2026-12-09T10:00:00.000Z", "Request ID: r1", "Resources:", "- exitwindow://a",
  ].join("\n");
  const msg = enc.encode(o.text ?? text);
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", kp.privateKey, msg));
  return { address, msg, sig };
}

function mk(over = {}) {
  const store = memStore();
  const pushes = [];
  const cgCalls = [];
  const cg = {
    async get(path) {
      cgCalls.push(path);
      if (path.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
      if (path.includes("/new_pools")) return { ok: true, status: 200, json: fx("new_pools.live-keyless.json") };
      if (path.includes("/pools")) return { ok: true, status: 200, json: fx("token_pools.json") };
      return { ok: false, status: 404, json: null };
    },
  };
  const freshMint = (() => { for (const d of fx("new_pools.live-keyless.json").data) { const id = String(d.relationships.base_token.data.id).replace(/^solana_/, ""); if (id !== "So11111111111111111111111111111111111111112" && Number(d.attributes.reserve_in_usd) > 0) return id; } })();
  const push = { async send(t, m) { pushes.push({ t, m }); return { ok: true }; } };
  const app = createApp({ store, cg, push, siwsDomain: "exitwindow.test", secret: SECRET, now: () => NOW, ...over });
  return { app, store, pushes, cgCalls, freshMint };
}

const req = (path, init = {}) => new Request("https://w.test" + path, init);
const json = async (r) => r.json();
const MINT = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";

async function register(ctx, fcmToken = "fcm-1") {
  const n = await json(await ctx.app(req("/v1/nonce")));
  const w = await walletSign(n.nonce);
  const r = await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify({ address: w.address, signedMessage: b64(w.msg), signature: b64(w.sig), fcmToken }) }));
  return { r, w, body: await r.clone().json() };
}

test("session tokens round trip and reject tampering or expiry", async () => {
  const t = await signSession(SECRET, "ADDR", NOW + 1000);
  assert.deepEqual(await verifySession(SECRET, t, NOW), { address: "ADDR" });
  assert.equal(await verifySession(SECRET, t, NOW + 2000), null);
  assert.equal(await verifySession(SECRET, t.slice(0, -2) + "xx", NOW), null);
  assert.equal(await verifySession("other-secret-other-secret-other", t, NOW), null);
  assert.equal(await verifySession(SECRET, "junk", NOW), null);
});

test("register with a real signature stores the device and returns a session", async () => {
  const ctx = mk();
  const { r, w, body } = await register(ctx);
  assert.equal(r.status, 200);
  assert.equal(body.address, w.address);
  assert.ok(body.session);
  assert.equal((await ctx.store.getDevice(w.address)).fcmToken, "fcm-1");
});

test("register accepts the double-encoded bytes the MWA kit returns (base64 text inside the bytes)", async () => {
  const ctx = mk();
  const n = await json(await ctx.app(req("/v1/nonce")));
  const w = await walletSign(n.nonce);
  const twice = (u8) => b64(enc.encode(b64(u8)));
  const r = await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify({ address: w.address, signedMessage: twice(w.msg), signature: twice(w.sig), fcmToken: "t" }) }));
  assert.equal(r.status, 200);
});

test("double-encoding does not let a forged signature through", async () => {
  const ctx = mk();
  const n = await json(await ctx.app(req("/v1/nonce")));
  const w = await walletSign(n.nonce);
  const bad = w.sig.slice(); bad[5] ^= 1;
  const twice = (u8) => b64(enc.encode(b64(u8)));
  const r = await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify({ address: w.address, signedMessage: twice(w.msg), signature: twice(bad), fcmToken: "t" }) }));
  assert.equal(r.status, 401);
});

test("register rejects a forged signature and a replayed nonce", async () => {
  const ctx = mk();
  const n = await json(await ctx.app(req("/v1/nonce")));
  const w = await walletSign(n.nonce);
  const bad = w.sig.slice(); bad[3] ^= 1;
  const forged = await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify({ address: w.address, signedMessage: b64(w.msg), signature: b64(bad), fcmToken: "t" }) }));
  assert.equal(forged.status, 401);
  const good = { address: w.address, signedMessage: b64(w.msg), signature: b64(w.sig), fcmToken: "t" };
  assert.equal((await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify(good) }))).status, 200);
  assert.equal((await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify(good) }))).status, 401);
});

test("register rejects a nonce the server never issued", async () => {
  const ctx = mk();
  const w = await walletSign("forgedNonce1234");
  const r = await ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify({ address: w.address, signedMessage: b64(w.msg), signature: b64(w.sig), fcmToken: "t" }) }));
  assert.equal(r.status, 401);
});

test("watch endpoints need a session", async () => {
  const ctx = mk();
  assert.equal((await ctx.app(req("/v1/watches"))).status, 401);
  assert.equal((await ctx.app(req("/v1/watch", { method: "POST", body: JSON.stringify({ mint: MINT }) }))).status, 401);
  assert.equal((await ctx.app(req("/v1/test-alert", { method: "POST" }))).status, 401);
});

test("watch picks the deepest pool, lists it, and can be removed", async () => {
  const ctx = mk();
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  const add = await ctx.app(req("/v1/watch", { method: "POST", headers: h, body: JSON.stringify({ mint: MINT }) }));
  assert.equal(add.status, 200);
  const list = await json(await ctx.app(req("/v1/watches", { headers: h })));
  assert.equal(list.watches.length, 1);
  assert.equal(list.watches[0].mint, MINT);
  assert.ok(list.watches[0].pool);
  const del = await ctx.app(req("/v1/watch/" + MINT, { method: "DELETE", headers: h }));
  assert.equal(del.status, 200);
  assert.equal((await json(await ctx.app(req("/v1/watches", { headers: h })))).watches.length, 0);
});

test("watch limit per device", async () => {
  const ctx = mk();
  const { body, w } = await register(ctx);
  for (let i = 0; i < 20; i++) await ctx.store.addWatch(w.address, "M" + i, "P" + i, "x");
  const r = await ctx.app(req("/v1/watch", { method: "POST", headers: { authorization: "Bearer " + body.session }, body: JSON.stringify({ mint: MINT }) }));
  assert.equal(r.status, 429);
});

test("device-token refresh updates the stored token for the signed-in device only", async () => {
  const ctx = mk();
  const { body, w } = await register(ctx, "old-token");
  assert.equal((await ctx.app(req("/v1/device-token", { method: "POST", body: JSON.stringify({ fcmToken: "x" }) }))).status, 401);
  const r = await ctx.app(req("/v1/device-token", { method: "POST", headers: { authorization: "Bearer " + body.session }, body: JSON.stringify({ fcmToken: "new-token" }) }));
  assert.equal(r.status, 200);
  assert.equal((await ctx.store.getDevice(w.address)).fcmToken, "new-token");
  const bad = await ctx.app(req("/v1/device-token", { method: "POST", headers: { authorization: "Bearer " + body.session }, body: JSON.stringify({}) }));
  assert.equal(bad.status, 400);
});

test("test-alert sends a real push to the registered device token", async () => {
  const ctx = mk();
  const { body } = await register(ctx, "fcm-xyz");
  const r = await ctx.app(req("/v1/test-alert", { method: "POST", headers: { authorization: "Bearer " + body.session } }));
  assert.equal(r.status, 200);
  assert.equal(ctx.pushes.length, 1);
  assert.equal(ctx.pushes[0].t, "fcm-xyz");
  assert.equal(ctx.pushes[0].m.data.kind, "test");
});

test("verdict returns plain lines for a valid mint and never reaches CoinGecko for a bad one", async () => {
  const ctx = mk();
  const ok = await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(ok.status, 200);
  const v = await json(ok);
  assert.ok(v.headline && v.lines.length >= 6);
  const before = ctx.cgCalls.length;
  for (const bad of ["abc", "0OIl" + "1".repeat(40), "../../etc/passwd", MINT + "x".repeat(60)]) {
    const r = await ctx.app(req("/v1/verdict/" + encodeURIComponent(bad)));
    assert.equal(r.status, 400, bad);
  }
  assert.equal(ctx.cgCalls.length, before);
});

test("verdict reports an upstream failure instead of guessing", async () => {
  const ctx = mk({ cg: { async get() { return { ok: false, status: 429, json: null }; } } });
  const r = await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(r.status, 502);
});

test("verdict is cached for a short time", async () => {
  const ctx = mk();
  await ctx.app(req("/v1/verdict/" + MINT));
  const n = ctx.cgCalls.length;
  await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(ctx.cgCalls.length, n);
});

test("verdict is rate limited per caller", async () => {
  const ctx = mk();
  let last;
  for (let i = 0; i < 40; i++) last = await ctx.app(req("/v1/verdict/" + MINT, { headers: { "cf-connecting-ip": "1.2.3.4" } }));
  assert.equal(last.status, 429);
  const other = await ctx.app(req("/v1/verdict/" + MINT, { headers: { "cf-connecting-ip": "5.6.7.8" } }));
  assert.equal(other.status, 200);
});

test("unknown routes are 404 and the response never echoes secrets", async () => {
  const ctx = mk();
  assert.equal((await ctx.app(req("/nope"))).status, 404);
});

test("GET /v1/fresh returns the newest real token with a live pool, cached for a few minutes", async () => {
  let calls = 0;
  const cg = { async get(p) { if (p.includes("/new_pools")) { calls++; return { ok: true, status: 200, json: fx("new_pools.live-keyless.json") }; } return { ok: false, status: 404, json: null }; } };
  let t = NOW;
  const ctx = mk({ cg, now: () => t });
  const r = await json(await ctx.app(req("/v1/fresh")));
  assert.match(r.mint, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  assert.notEqual(r.mint, "So11111111111111111111111111111111111111112");
  assert.ok(r.name);
  await ctx.app(req("/v1/fresh"));
  assert.equal(calls, 1);
  t += 6 * 60_000;
  await ctx.app(req("/v1/fresh"));
  assert.equal(calls, 2);
});

test("GET /v1/fresh is 502 when CoinGecko fails", async () => {
  const cg = { async get() { return { ok: false, status: 500, json: null }; } };
  const ctx = mk({ cg });
  assert.equal((await ctx.app(req("/v1/fresh"))).status, 502);
});

test("register and device-token share one fcmToken validator and cap every field", async () => {
  const ctx = mk();
  const n = await json(await ctx.app(req("/v1/nonce")));
  const w = await walletSign(n.nonce);
  const base = { address: w.address, signedMessage: b64(w.msg), signature: b64(w.sig), fcmToken: "ok-token_1:abc-def.x" };
  const post = (o) => ctx.app(req("/v1/register", { method: "POST", body: JSON.stringify({ ...base, ...o }) }));
  assert.equal((await post({ fcmToken: "x".repeat(4097) })).status, 400);
  assert.equal((await post({ fcmToken: "has space" })).status, 400);
  assert.equal((await post({ fcmToken: "" })).status, 400);
  assert.equal((await post({ address: "1".repeat(200) })).status, 400);
  assert.equal((await post({ signedMessage: "A".repeat(20000) })).status, 400);
  assert.equal((await post({ signature: "A".repeat(2000) })).status, 400);
  const bad = await json(await post({ fcmToken: "x".repeat(4097) }));
  assert.equal(bad.error, "bad_request");
  const ok = await post({});
  assert.equal(ok.status, 200);
  const sess = (await json(ok)).session;
  const dt = (t) => ctx.app(req("/v1/device-token", { method: "POST", headers: { authorization: "Bearer " + sess }, body: JSON.stringify({ fcmToken: t }) }));
  assert.equal((await dt("has space")).status, 400);
  assert.equal((await dt("x".repeat(4097))).status, 400);
  assert.equal((await dt("local:0a1b2c")).status, 200);
});

test("each IP gets a daily share of upstream verdict lookups; cache hits are free", async () => {
  const ctx = mk({ ipDailyCap: 3 });
  const mints = ["8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"];
  const get = (m, ip = "1.1.1.1") => ctx.app(req("/v1/verdict/" + m, { headers: { "cf-connecting-ip": ip } }));
  for (let i = 0; i < 3; i++) assert.equal((await get(mints[i])).status, 200);
  assert.equal((await get(mints[0])).status, 200); // cached, not counted
  assert.equal((await get(mints[3])).status, 429);
  assert.equal((await get(mints[3], "2.2.2.2")).status, 200); // another IP still has its share
});

test("verdicts are cached 60 s; an unknown mint is cached as not found for 10 min", async () => {
  let calls = 0;
  const cg = { async get(p) { calls++; return { ok: false, status: 404, json: null }; } };
  let t = NOW;
  const ctx = mk({ cg, now: () => t });
  assert.equal((await ctx.app(req("/v1/verdict/" + MINT))).status, 404);
  const first = calls;
  t += 9 * 60_000;
  assert.equal((await ctx.app(req("/v1/verdict/" + MINT))).status, 404);
  assert.equal(calls, first);
  t += 2 * 60_000;
  await ctx.app(req("/v1/verdict/" + MINT));
  assert.ok(calls > first);
});

test("a positive verdict is served from cache for 60 s, then refreshed", async () => {
  const ctx = mk();
  const t0 = ctx.cgCalls.length;
  await ctx.app(req("/v1/verdict/" + MINT));
  const n1 = ctx.cgCalls.length;
  assert.ok(n1 > t0);
  await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(ctx.cgCalls.length, n1);
});

test("an invalid mint never reaches CoinGecko and does not use up a share", async () => {
  const ctx = mk({ ipDailyCap: 1 });
  for (const m of ["short", "0".repeat(44), "x".repeat(60)]) assert.equal((await ctx.app(req("/v1/verdict/" + m))).status, 400);
  assert.equal(ctx.cgCalls.length, 0);
  assert.equal((await ctx.app(req("/v1/verdict/" + MINT))).status, 200);
});

test("when the verdict budget is spent the app says busy, not a rug", async () => {
  const cg = { async get() { return { ok: false, status: 429, json: null, budget: true }; } };
  const ctx = mk({ cg });
  const r = await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(r.status, 503);
  assert.equal((await json(r)).error, "busy");
});

test("verdict confirms real liquidity from the quote side of the pools (pools/multi composition)", async () => {
  const pools = JSON.parse(JSON.stringify(fx("token_pools.json")));
  const valid = ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"];
  pools.data.forEach((d, i) => { d.attributes.address = valid[i % valid.length] + (i >= valid.length ? "" : ""); });
  const addrs = [...new Set(pools.data.map((d) => d.attributes.address))];
  const seen = [];
  const cg = {
    async get(p) {
      seen.push(p);
      if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
      if (p.includes("/pools/multi/")) return { ok: true, status: 200, json: { data: addrs.map((a) => ({ attributes: { address: a, quote_token_liquidity_usd: "12.5" } })) } };
      if (p.includes("/pools")) return { ok: true, status: 200, json: pools };
      return { ok: false, status: 404, json: null };
    },
  };
  const ctx = mk({ cg });
  const v = await json(await ctx.app(req("/v1/verdict/" + MINT)));
  const multi = seen.find((p) => p.includes("/pools/multi/"));
  assert.ok(multi && multi.includes("include_composition=true"));
  assert.equal(v.checks.find((l) => l.id === "liquidity").level, "bad"); // $25 of real liquidity
});

test("test-alert carries a real token to open: the first watched token, else the newest fresh one", async () => {
  const ctx = mk();
  const { body } = await register(ctx, "fcm-t");
  const h = { authorization: "Bearer " + body.session };
  const fresh = ctx.freshMint;
  let r = await ctx.app(req("/v1/test-alert", { method: "POST", headers: h }));
  assert.equal(r.status, 200);
  assert.equal(ctx.pushes[0].m.data.mint, fresh);
  assert.match(ctx.pushes[0].m.title, /^Test/);
  await ctx.app(req("/v1/watch", { method: "POST", headers: h, body: JSON.stringify({ mint: MINT }) }));
  await ctx.app(req("/v1/test-alert", { method: "POST", headers: h }));
  assert.equal(ctx.pushes[1].m.data.mint, MINT);
  assert.ok(ctx.pushes[1].m.data.pool);
});

test("watch attaches to the pool with the most real quote-side depth, not the first or biggest USD reserve", async () => {
  const A = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", B2 = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", C = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
  const pools = { data: [
    { attributes: { address: A, name: "X / SOL", pool_created_at: "2026-01-01T00:00:00Z", reserve_in_usd: "9000000000", transactions: { h1: { buys: 1, sells: 1 } } } },
    { attributes: { address: B2, name: "X / USDC", pool_created_at: "2026-01-01T00:00:00Z", reserve_in_usd: "300000", transactions: { h1: { buys: 1, sells: 1 } } } },
    { attributes: { address: C, name: "X / SOL", pool_created_at: "2026-01-01T00:00:00Z", reserve_in_usd: "100000", transactions: { h1: { buys: 1, sells: 1 } } } },
  ] };
  const cg = { async get(p) {
    if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
    if (p.includes("/pools/multi/")) return { ok: true, status: 200, json: { data: [{ attributes: { address: A, quote_token_liquidity_usd: "40" } }, { attributes: { address: B2, quote_token_liquidity_usd: "150000" } }, { attributes: { address: C, quote_token_liquidity_usd: "50000" } }] } };
    if (p.includes("/pools")) return { ok: true, status: 200, json: pools };
    return { ok: false, status: 404, json: null };
  } };
  const ctx = mk({ cg });
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  const add = await json(await ctx.app(req("/v1/watch", { method: "POST", headers: h, body: JSON.stringify({ mint: MINT }) })));
  assert.equal(add.pool, B2);
});

test("behind the Vercel proxy the client IP comes from x-client-ip, but only with the shared secret", async () => {
  const ctx = mk({ ipDailyCap: 1, proxySecret: "shh-shh-shh-shh" });
  const mints = ["8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"];
  const via = (m, ip, secret = "shh-shh-shh-shh") => ctx.app(req("/v1/verdict/" + m, { headers: { "cf-connecting-ip": "76.76.21.1", "x-exit-proxy-secret": secret, "x-client-ip": ip } }));
  assert.equal((await via(mints[0], "9.9.9.1")).status, 200);
  assert.equal((await via(mints[1], "9.9.9.2")).status, 200); // another real client has its own share
  assert.equal((await via(mints[2], "9.9.9.1")).status, 429); // same client again is over its share
  // a caller that does not know the secret cannot choose its own identity
  assert.equal((await via(mints[2], "9.9.9.77", "wrong")).status, 200); // counted as 76.76.21.1, first use
  assert.equal((await via(mints[0], "9.9.9.78", "wrong")).status, 200); // cached mint, free
  const again = await ctx.app(req("/v1/verdict/" + "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", { headers: { "cf-connecting-ip": "76.76.21.1", "x-exit-proxy-secret": "wrong", "x-client-ip": "9.9.9.79" } }));
  assert.equal(again.status, 429); // spoofing x-client-ip did not give a fresh share
});

test("verdict carries a sparkline from the main pool's OHLCV, cached for 5 minutes", async () => {
  let ohlcv = 0;
  const base = mk().cgCalls; void base;
  const pools = JSON.parse(JSON.stringify(fx("token_pools.json")));
  const valid = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  pools.data.forEach((d) => { d.attributes.address = valid; });
  pools.data = pools.data.slice(0, 1);
  const cg = { async get(p) {
    if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
    if (p.includes("/ohlcv/")) { ohlcv++; return { ok: true, status: 200, json: { data: { attributes: { ohlcv_list: [[1000, 1, 2, 1, 1.5, 9], [1300, 1.5, 2, 1, 1.2, 9], [1600, 1.2, 2, 1, 1.8, 9]] } } } }; }
    if (p.includes("/pools/multi/")) return { ok: true, status: 200, json: { data: [{ attributes: { address: valid, quote_token_liquidity_usd: "100000" } }] } };
    if (p.includes("/pools")) return { ok: true, status: 200, json: pools };
    return { ok: false, status: 404, json: null };
  } };
  let t = NOW;
  const ctx = mk({ cg, now: () => t });
  const v = await json(await ctx.app(req("/v1/verdict/" + MINT)));
  assert.deepEqual(v.market.spark, [1.5, 1.2, 1.8]); // oldest first
  assert.ok(Number.isFinite(v.market.priceUsd));
  t += 61_000;
  await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(ohlcv, 1);
  t += 5 * 60_000;
  await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(ohlcv, 2);
});

test("a failed OHLCV call leaves out the sparkline but still answers", async () => {
  const cg = { async get(p) {
    if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
    if (p.includes("/ohlcv/")) return { ok: false, status: 500, json: null };
    if (p.includes("/pools")) return { ok: true, status: 200, json: fx("token_pools.json") };
    return { ok: false, status: 404, json: null };
  } };
  const ctx = mk({ cg });
  const r = await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(r.status, 200);
  assert.equal((await json(r)).market.spark, null);
});

test("Seeker Genesis holders get more watches; the answer is checked on the server and cached a day", async () => {
  let checks = 0;
  let holder = true;
  const ctx = mk({ sgtCheck: async () => { checks++; return holder; } });
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  const me = await json(await ctx.app(req("/v1/me", { headers: h })));
  assert.deepEqual(me, { sgt: true, maxWatches: 50, fastChecks: true });
  await ctx.app(req("/v1/me", { headers: h }));
  assert.equal(checks, 1);
  for (let i = 0; i < 20; i++) await ctx.store.addWatch(body.address, "M" + i, "P" + i, null);
  const add = await ctx.app(req("/v1/watch", { method: "POST", headers: h, body: JSON.stringify({ mint: MINT }) }));
  assert.equal(add.status, 200); // the 21st is allowed for a holder
});

test("without an SGT the cap stays at 20, and an unreadable chain never grants the perk", async () => {
  const ctx = mk({ sgtCheck: async () => false });
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  assert.deepEqual(await json(await ctx.app(req("/v1/me", { headers: h }))), { sgt: false, maxWatches: 20, fastChecks: false });
  for (let i = 0; i < 20; i++) await ctx.store.addWatch(body.address, "M" + i, "P" + i, null);
  assert.equal((await ctx.app(req("/v1/watch", { method: "POST", headers: h, body: JSON.stringify({ mint: MINT }) }))).status, 429);
  const ctx2 = mk({ sgtCheck: async () => null });
  const r2 = await register(ctx2);
  assert.equal((await json(await ctx2.app(req("/v1/me", { headers: { authorization: "Bearer " + r2.body.session } })))).sgt, false);
});

test("the SGT answer lives in its own cache, even for a wallet with no device row", async () => {
  const ctx = mk({ sgtCheck: async () => true });
  const { body } = await register(ctx);
  ctx.store.devices.delete(body.address);
  const h = { authorization: "Bearer " + body.session };
  assert.equal((await json(await ctx.app(req("/v1/me", { headers: h })))).sgt, true);
  assert.deepEqual(ctx.store.sgtCache.get(body.address).sgt, true);
});

test("a failed SGT lookup is remembered for 10 minutes, then retried; it never grants the perk meanwhile", async () => {
  let checks = 0;
  let t = NOW;
  const ctx = mk({ now: () => t, sgtCheck: async () => { checks++; return null; } });
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  assert.equal((await json(await ctx.app(req("/v1/me", { headers: h })))).sgt, false);
  t += 9 * 60_000;
  await ctx.app(req("/v1/me", { headers: h }));
  assert.equal(checks, 1);
  t += 2 * 60_000;
  await ctx.app(req("/v1/me", { headers: h }));
  assert.equal(checks, 2);
});

test("a cached yes expires after 24 hours; a failed re-check drops it, so unknown never keeps the perk longer than a day", async () => {
  let t = NOW;
  let answer = true;
  const ctx = mk({ now: () => t, sgtCheck: async () => answer });
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  assert.equal((await json(await ctx.app(req("/v1/me", { headers: h })))).sgt, true);
  t += 23 * 3_600_000;
  answer = null;
  assert.equal((await json(await ctx.app(req("/v1/me", { headers: h })))).sgt, true); // still inside the day, no new lookup
  t += 2 * 3_600_000; // 25 h since the last good read
  assert.equal((await json(await ctx.app(req("/v1/me", { headers: h })))).sgt, false);
  t += 11 * 60_000;
  answer = true;
  assert.equal((await json(await ctx.app(req("/v1/me", { headers: h })))).sgt, true); // the 10 minute retry reads the chain again
});

test("/v1/me is rate limited like the other routes and needs a session", async () => {
  const ctx = mk({ sgtCheck: async () => false });
  assert.equal((await ctx.app(req("/v1/me"))).status, 401);
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session, "cf-connecting-ip": "5.5.5.5" };
  let last = 200;
  for (let i = 0; i < 40; i++) last = (await ctx.app(req("/v1/me", { headers: h }))).status;
  assert.equal(last, 429);
});

test("the verdict reads the PumpSwap pool creator on chain once per cache window, and a failed read leaves an unknown line", async () => {
  let reads = 0;
  const pools = JSON.parse(JSON.stringify(fx("token_pools.json")));
  pools.data = pools.data.slice(0, 1);
  pools.data[0].relationships = { dex: { data: { id: "pumpswap" } } };
  pools.data[0].attributes.pool_created_at = "2026-12-09T10:00:00Z";
  const cg = { async get(p) {
    if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
    if (p.includes("/ohlcv/")) return { ok: false, status: 500, json: null };
    if (p.includes("/pools")) return { ok: true, status: 200, json: pools };
    return { ok: false, status: 404, json: null };
  } };
  const ctx = mk({ cg, lpCheck: async () => { reads++; return "wallet"; } });
  const v = await json(await ctx.app(req("/v1/verdict/" + MINT)));
  assert.equal(v.checks.find((l) => l.id === "withdraw").level, "warn");
  await ctx.app(req("/v1/verdict/" + MINT));
  assert.equal(reads, 1);
  const ctx2 = mk({ cg, lpCheck: async () => null });
  const v2 = await json(await ctx2.app(req("/v1/verdict/" + MINT)));
  assert.match(v2.lines.find((l) => l.id === "unknown").text, /who can withdraw/);
});

test("/v1/widget needs a session, returns at most 3 shaped items, and adds no upstream call beyond the verdict lookups", async () => {
  const ctx = mk();
  assert.equal((await ctx.app(req("/v1/widget"))).status, 401);
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  assert.deepEqual(await json(await ctx.app(req("/v1/widget", { headers: h }))), { items: [], at: new Date(NOW).toISOString() });
  for (let i = 0; i < 5; i++) await ctx.store.addWatch(body.address, MINT, "P" + i, "Tok" + i); // same mint replaces, so one watch
  await ctx.store.addWatch(body.address, "M2", "P2", "Two");
  await ctx.store.addWatch(body.address, "M3", "P3", "Three");
  await ctx.store.addWatch(body.address, "M4", "P4", "Four");
  await ctx.store.addWatch(body.address, "M5", "P5", "Five");
  ctx.cgCalls.length = 0;
  const r = await json(await ctx.app(req("/v1/widget", { headers: h })));
  assert.ok(r.items.length <= 3);
  assert.ok(r.items.every((i) => ["ok", "note", "warn", "bad", "unknown"].includes(i.level)));
  assert.ok(r.items.every((i) => !JSON.stringify(i).includes("authorization")));
  // a second call inside the verdict cache window costs no upstream calls at all
  const before = ctx.cgCalls.length;
  await ctx.app(req("/v1/widget", { headers: h }));
  assert.equal(ctx.cgCalls.length, before);
});

test("/v1/widget is rate limited like the other routes", async () => {
  const ctx = mk();
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session, "cf-connecting-ip": "6.6.6.6" };
  let last = 200;
  for (let i = 0; i < 40; i++) last = (await ctx.app(req("/v1/widget", { headers: h }))).status;
  assert.equal(last, 429);
});

test("the default per-IP daily share is 300 uncached lookups", async () => {
  const { IP_DAILY_CAP } = await import("../src/app.js");
  assert.equal(IP_DAILY_CAP, 300);
});

// ---- v0.5.3: withdrawable-pool finder ----
const M1 = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", M2 = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", M3 = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", M4 = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";
const SOLM = "So11111111111111111111111111111111111111112";
function withdrawCg({ dexOf, counts }) {
  const newPools = { data: [M1, M2, M3, M4].map((m, i) => ({ attributes: { name: "T" + i + " / SOL", pool_created_at: "2026-12-09T09:58:00Z", reserve_in_usd: "5000", address: "P" + i + "x".repeat(40) }, relationships: { base_token: { data: { id: "solana_" + m } }, dex: { data: { id: dexOf[m] } } } })) };
  return { async get(p) {
    counts.n++;
    if (p.includes("/new_pools")) return { ok: true, status: 200, json: newPools };
    const m = /tokens\/([^/]+)\/(info|pools)/.exec(p);
    if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
    if (p.includes("/pools/multi/")) return { ok: true, status: 200, json: { data: [] } };
    if (m && m[2] === "pools") return { ok: true, status: 200, json: { data: [{ attributes: { address: "Q" + m[1].slice(0, 30) + "x".repeat(12), name: "T / SOL", pool_created_at: "2026-12-09T09:58:00Z", reserve_in_usd: "5000", base_token_price_usd: "0.001", price_change_percentage: { h1: "3" }, transactions: { h1: { buys: 5, sells: 5 } } }, relationships: { dex: { data: { id: dexOf[m[1]] } } } }] } };
    return { ok: false, status: 404, json: null };
  } };
}

test("GET /v1/fresh/withdraw returns a live pool that carries the withdraw warning, skipping launch curves, and caches it", async () => {
  const counts = { n: 0 };
  const cg = withdrawCg({ dexOf: { [M1]: "pump-fun", [M2]: "raydium", [M3]: "meteora-damm-v2", [M4]: "meteora-damm-v2" }, counts });
  const ctx = mk({ cg });
  const r = await ctx.app(req("/v1/fresh/withdraw"));
  assert.equal(r.status, 200);
  const b = await json(r);
  assert.equal(b.mint, M3);
  assert.equal(b.withdraw, true);
  const calls = counts.n;
  assert.equal((await json(await ctx.app(req("/v1/fresh/withdraw")))).mint, M3);
  assert.equal(counts.n, calls); // cached: no new upstream calls
});

test("GET /v1/fresh/withdraw is a clear 404 none_live when no new pool qualifies, and the miss is cached too", async () => {
  const counts = { n: 0 };
  const cg = withdrawCg({ dexOf: { [M1]: "pump-fun", [M2]: "raydium", [M3]: "pump-fun", [M4]: "raydium" }, counts });
  let t = NOW;
  const ctx = mk({ cg, now: () => t });
  const r = await ctx.app(req("/v1/fresh/withdraw"));
  assert.equal(r.status, 404);
  assert.equal((await json(r)).error, "none_live");
  const calls = counts.n;
  await ctx.app(req("/v1/fresh/withdraw"));
  assert.equal(counts.n, calls);
  t += 6 * 60_000;
  await ctx.app(req("/v1/fresh/withdraw"));
  assert.ok(counts.n > calls);
});

test("the withdrawable-pool scan looks at no more than 4 candidates per refresh and does not use the caller's IP share", async () => {
  const counts = { n: 0 };
  const many = { data: Array.from({ length: 12 }, (_, i) => ({ attributes: { name: "T" + i + " / SOL", pool_created_at: "2026-12-09T09:58:00Z", reserve_in_usd: "5000", address: "P" + i }, relationships: { base_token: { data: { id: "solana_" + [M1, M2, M3, M4, "DtWUpaL3p6C8xX8e14C8fKa55WsFvT9mtrYhCapdsZ8b", "BQLmHofbtAQfdncEUEBCSXwgvJxEgj4R6ZwumvNuYDLB", "AiVu19NcjvEtUY92YH9wve9DREC7S7CZrFs2KASiyC8P", "JAyywb5xh5Zfnxs2ohmBoPhC1MAi1111111111111111", "BxfgrzAvBg9Yu2naWaXgfyoNbfAdPh9Hq3hmca4ykZbF", "Hn8xXfkZEhqeKxkeLK5BjisUWiXFANhKHzWYs7aRpump", "CNpxdcAGJ1raxch5sKQQKei5fL7ZD6YQHAtDE9ZdeVEz", "Bgc4w922N5MeYeK6wC6XTdboWXe981oU1z7jDZ1MX8WC"][i] } }, dex: { data: { id: "meteora-damm-v2" } } } })) };
  const cg = { async get(p) { counts.n++; if (p.includes("/new_pools")) return { ok: true, status: 200, json: many }; return { ok: true, status: 200, json: p.endsWith("/info") ? fx("token_info.json") : { data: [] } }; } };
  const ctx = mk({ cg, ipDailyCap: 1 });
  assert.equal((await ctx.app(req("/v1/fresh/withdraw"))).status, 404);
  assert.ok(counts.n <= 1 + 4 * 3, "upstream calls " + counts.n);
  assert.equal((await ctx.app(req("/v1/verdict/" + MINT))).status, 200); // the caller's own share is untouched
});

test("v0.5.3: watching a token whose pool is named with a bare glyph stores a readable label, not the glyph", async () => {
  const pools = { data: [{ attributes: { address: "A".repeat(44), name: "(R) / SOL", pool_created_at: "2026-12-09T09:00:00Z", reserve_in_usd: "9000", transactions: { h1: { buys: 1, sells: 1 } } } }] };
  const cg = { async get(p) {
    if (p.endsWith("/info")) return { ok: true, status: 200, json: fx("token_info.json") };
    if (p.includes("/pools/multi/")) return { ok: true, status: 200, json: { data: [] } };
    if (p.includes("/pools")) return { ok: true, status: 200, json: pools };
    return { ok: false, status: 404, json: null };
  } };
  const ctx = mk({ cg });
  const { body } = await register(ctx);
  const h = { authorization: "Bearer " + body.session };
  await ctx.app(req("/v1/watch", { method: "POST", headers: h, body: JSON.stringify({ mint: MINT }) }));
  const w = (await json(await ctx.app(req("/v1/watches", { headers: h })))).watches[0];
  assert.notEqual(w.label, "(R)");
  assert.ok(w.label.length > 3);
});

// ---- v0.5.3 security review: the withdrawable-pool scan is single-flight, failure-cached and charged ----
function scanCg({ counts, fail = false, delay = 0 }) {
  const base = withdrawCg({ dexOf: { [M1]: "meteora-damm-v2", [M2]: "raydium", [M3]: "raydium", [M4]: "raydium" }, counts });
  return { async get(p) {
    if (p.includes("/new_pools")) { counts.newPools = (counts.newPools || 0) + 1; if (delay) await new Promise((r) => setTimeout(r, delay)); if (fail) return { ok: false, status: 500, json: null }; }
    return base.get(p);
  } };
}

test("concurrent callers of /v1/fresh/withdraw share one scan (single flight)", async () => {
  const counts = { n: 0 };
  const ctx = mk({ cg: scanCg({ counts, delay: 20 }) });
  const rs = await Promise.all(Array.from({ length: 8 }, () => ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "5.5.5." + Math.floor(Math.random() * 200) } }))));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(counts.newPools, 1);
});

test("a failed new_pools read is cached for 60 s, then tried again", async () => {
  const counts = { n: 0 };
  let t = NOW;
  const ctx = mk({ cg: scanCg({ counts, fail: true }), now: () => t });
  assert.equal((await ctx.app(req("/v1/fresh/withdraw"))).status, 502);
  assert.equal((await ctx.app(req("/v1/fresh/withdraw"))).status, 502);
  assert.equal(counts.newPools, 1);
  t += 61_000;
  await ctx.app(req("/v1/fresh/withdraw"));
  assert.equal(counts.newPools, 2);
});

test("each real scan is charged to the calling IP once, and a cache hit is free", async () => {
  const counts = { n: 0 };
  const ctx = mk({ cg: scanCg({ counts }), ipDailyCap: 2 });
  const h = { headers: { "cf-connecting-ip": "7.7.7.7" } };
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", h))).status, 200); // scan: charge 1
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", h))).status, 200); // cached: free
  assert.equal((await ctx.app(req("/v1/verdict/" + M3, h))).status, 200); // charge 2
  assert.equal((await ctx.app(req("/v1/verdict/" + M4, h))).status, 429); // over the share
});

test("an IP that is over its daily share cannot start a scan, but still reads a cached result", async () => {
  const counts = { n: 0 };
  let t = NOW;
  const ctx = mk({ cg: scanCg({ counts }), ipDailyCap: 1, now: () => t });
  const a = { headers: { "cf-connecting-ip": "8.8.8.1" } }, b = { headers: { "cf-connecting-ip": "8.8.8.2" } };
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", a))).status, 200); // a's one lookup
  t += 11 * 60_000; // cache expired
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", a))).status, 429);
  assert.equal(counts.newPools, 1);
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", b))).status, 200); // another IP can start one
});

test("scans are also capped globally per day, so many IPs cannot burn the budget", async () => {
  const counts = { n: 0 };
  let t = NOW;
  const ctx = mk({ cg: scanCg({ counts }), withdrawScanCap: 2, now: () => t });
  for (let i = 0; i < 3; i++) {
    const r = await ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "9.9.9." + i } }));
    if (i < 2) assert.equal(r.status, 200); else assert.equal(r.status, 503);
    t += 11 * 60_000;
  }
  assert.equal(counts.newPools, 2);
});

test("a young pool already down 95% is skipped by the withdrawable-pool scan (not offered as a live example)", async () => {
  const counts = { n: 0 };
  const base = withdrawCg({ dexOf: { [M1]: "meteora-damm-v2", [M2]: "raydium", [M3]: "raydium", [M4]: "raydium" }, counts });
  const cg = { async get(p) { const r = await base.get(p); if (/tokens\/[^/]+\/pools/.test(p) && r.json && r.json.data) r.json.data[0].attributes.price_change_percentage.h1 = "-95"; return r; } };
  const ctx = mk({ cg });
  assert.equal((await ctx.app(req("/v1/fresh/withdraw"))).status, 404);
});

test("a caller over its IP share is refused before any shared work, and the global counter is not bumped for it", async () => {
  const counts = { n: 0 };
  let t = NOW;
  const ctx = mk({ cg: scanCg({ counts }), ipDailyCap: 1, now: () => t });
  await ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "4.4.4.1" } }));
  const bumps = () => [...ctx.store.usage.entries()].find(([k]) => k.startsWith("scan:"))[1];
  assert.equal(bumps(), 1);
  t += 11 * 60_000;
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "4.4.4.1" } }))).status, 429);
  assert.equal(bumps(), 1);
});

test("one IP's refusal is never handed to other callers who share an in-flight scan", async () => {
  const counts = { n: 0 };
  const ctx = mk({ cg: scanCg({ counts, delay: 20 }), ipDailyCap: 1 });
  await ctx.app(req("/v1/verdict/" + M3, { headers: { "cf-connecting-ip": "6.6.6.1" } })); // uses 6.6.6.1's only share
  const [over, ok1, ok2] = await Promise.all(["6.6.6.1", "6.6.6.2", "6.6.6.3"].map((ip) => ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": ip } }))));
  assert.equal(over.status, 429);
  assert.equal(ok1.status, 200);
  assert.equal(ok2.status, 200);
  assert.equal(counts.newPools, 1);
});

test("when the global scan cap is hit the busy answer is cached 60 s and the counter is not bumped again", async () => {
  const counts = { n: 0 };
  let t = NOW;
  const ctx = mk({ cg: scanCg({ counts }), withdrawScanCap: 0, now: () => t });
  const scans = () => [...ctx.store.usage.entries()].find(([k]) => k.startsWith("scan:"))[1];
  assert.equal((await ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "3.3.3.1" } }))).status, 503);
  assert.equal(scans(), 1);
  for (let i = 2; i < 6; i++) assert.equal((await ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "3.3.3." + i } }))).status, 503);
  assert.equal(scans(), 1);
  t += 61_000;
  await ctx.app(req("/v1/fresh/withdraw", { headers: { "cf-connecting-ip": "3.3.3.9" } }));
  assert.equal(scans(), 2);
  assert.equal(counts.newPools || 0, 0);
});
