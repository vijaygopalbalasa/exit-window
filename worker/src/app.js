import { safeEqual } from "./safe-equal.js";
import { verifySiws, b58decode } from "./siws.js";
import { signSession, verifySession } from "./session.js";
import { parseInfo } from "./normalize.js";
import { validFcmToken, validAddress, validSignedMessage, validSignature } from "./validate.js";
import { buildVerdict, mainPool, parseTokenPools } from "./verdict.js";
import { shapeWidget } from "./widget.js";
import { displayName } from "./label.js";

const NONCE_TTL_MS = 5 * 60_000;
const SESSION_TTL_MS = 30 * 24 * 3_600_000;
const MAX_WATCHES = 20;
const MAX_WATCHES_SGT = 50; // Seeker Genesis Token holders
const SGT_TTL_MS = 24 * 3_600_000;
const SGT_RETRY_MS = 10 * 60_000;
const VERDICT_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 10 * 60_000;
export const IP_DAILY_CAP = 300;
const WITHDRAW_SCAN_CAP = 300; // real withdrawable-pool scans per UTC day, across all callers // upstream verdict lookups per IP per UTC day (cache hits are free)
const RATE = { windowMs: 60_000, max: 30 };
const NET = "solana";

const j = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export function validMint(s) {
  if (typeof s !== "string" || s.length < 32 || s.length > 44) return false;
  try {
    return b58decode(s).length === 32;
  } catch {
    return false;
  }
}

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
// The MWA kit hands back the signed message and signature as bytes that are themselves base64 text. Accept
// either form: raw bytes, or bytes that decode (once more) to the expected thing. Verification is still done
// on the exact decoded bytes, so this cannot widen what is accepted.
const asciiB64 = (u8) => {
  const s = new TextDecoder().decode(u8);
  return /^[A-Za-z0-9+/]+={0,2}$/.test(s) ? unb64(s) : null;
};
function unwrapSigned(message, signature) {
  let sig = signature;
  if (sig.length !== 64) {
    const inner = asciiB64(sig);
    if (inner && inner.length === 64) sig = inner;
  }
  let msg = message;
  if (!/ wants you to sign in with your Solana account:/.test(new TextDecoder().decode(msg).slice(0, 200))) {
    const inner = asciiB64(msg);
    if (inner) msg = inner;
  }
  return { message: msg, signature: sig };
}

const randomNonce = () => {
  const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const b = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(b, (x) => a[x % a.length]).join("");
};

export function createApp({ store, cg, push, siwsDomain, secret, now = Date.now, ipDailyCap = IP_DAILY_CAP, withdrawScanCap = WITHDRAW_SCAN_CAP, proxySecret = "", sgtCheck = async () => null, lpCheck = async () => null }) {
  const verdictCache = new Map();
  const hits = new Map();

  function limited(ip) {
    const t = now();
    const arr = (hits.get(ip) || []).filter((x) => t - x < RATE.windowMs);
    arr.push(t);
    hits.set(ip, arr);
    if (hits.size > 5000) hits.clear();
    return arr.length > RATE.max;
  }

  // Seeker Genesis Token holder? Read on the server (the app cannot claim it), cached a day. Unknown never grants the perk.
  async function isSgt(address) {
    const c = await store.getSgt(address);
    const ttl = c && c.sgt === null ? SGT_RETRY_MS : SGT_TTL_MS;
    if (c && now() - c.checkedAt < ttl) return c.sgt === true;
    const v = await sgtCheck(address);
    if (v === null || v === undefined) {
      // Unknown: remembered for 10 minutes. A cached yes only lives 24 hours, so a failed re-check at that point drops it.
      await store.setSgt(address, null, now());
      return false;
    }
    await store.setSgt(address, v, now());
    return v;
  }

  async function session(request) {
    const h = request.headers.get("authorization") || "";
    const m = /^Bearer (.+)$/.exec(h);
    return m ? verifySession(secret, m[1], now()) : null;
  }

  // A live new pool that carries the "whoever added the liquidity can withdraw it" warning. Looked at only when asked for,
  // at most 4 candidates per refresh, cached 10 minutes when found and 5 when not, so it stays well inside the verdict budget.
  // It reads verdicts without charging the caller's per-IP share.
  const WITHDRAW_DEXES = new Set(["pumpswap", "meteora-damm-v2"]);
  let withdrawFound = null; // { at, value, failed }
  let withdrawInflight = null;
  const day = () => new Date(now()).toISOString().slice(0, 10);
  // Returns { value } (a token or null for "none live") or { error }: "upstream", "limited" (this IP is over its share) or "busy" (the day's scan cap).
  // One scan at a time is shared by every concurrent caller; a scan is charged once to the global daily cap and once to the caller's IP;
  // a failed read is remembered for 60 s. Every upstream call goes through the verdict budget counter.
  async function withdrawToken(ip) {
    // 1. A cached answer (found, none live, failed or busy) is free for everyone.
    if (withdrawFound) {
      const age = now() - withdrawFound.at;
      const ttl = withdrawFound.failed || withdrawFound.busy ? 60_000 : withdrawFound.value ? 10 * 60_000 : 5 * 60_000;
      if (age < ttl) return withdrawFound.busy ? { error: "busy" } : withdrawFound.failed ? { error: "upstream" } : { value: withdrawFound.value };
    }
    // 2. Anything uncached is charged to the caller's own IP first. That decision is per caller and never shared.
    if (!(await ipAllowed(ip))) return { error: "limited" };
    // 3. One shared scan. The global daily counter is bumped only when a real scan starts. The promise is set before the first
    //    await, so callers that arrive together all share it, and it carries scan data only.
    if (!withdrawInflight) {
      withdrawInflight = (async () => {
        let overCap = false;
        try { overCap = (await store.bumpUsage("scan:" + day())) > withdrawScanCap; } catch { /* the budget counter still limits the calls */ }
        if (overCap) {
          withdrawFound = { at: now(), value: null, busy: true };
          return { error: "busy" };
        }
        return scanWithdraw();
      })().finally(() => { withdrawInflight = null; });
    }
    return withdrawInflight;
  }

  async function scanWithdraw() {
    const r = await cg.get("/onchain/networks/" + NET + "/new_pools");
    if (!r.ok || !r.json || !Array.isArray(r.json.data)) {
      withdrawFound = { at: now(), value: null, failed: true };
      return { error: "upstream" };
    }
    let value = null;
    let looked = 0;
    for (const d of r.json.data) {
      const a = d.attributes || {};
      const dex = d.relationships && d.relationships.dex && d.relationships.dex.data && d.relationships.dex.data.id;
      const id = d.relationships && d.relationships.base_token && d.relationships.base_token.data && d.relationships.base_token.data.id;
      const mint = id ? String(id).replace(/^solana_/, "") : "";
      if (!WITHDRAW_DEXES.has(dex) || !validMint(mint) || mint === "So11111111111111111111111111111111111111112" || !(Number(a.reserve_in_usd) > 0)) continue;
      if (looked++ >= 4) break;
      const res = await fetchVerdict(mint, null);
      const v = res && res.verdict;
      if (!v) continue;
      const w = v.checks.find((l) => l.id === "withdraw");
      const liq = v.checks.find((l) => l.id === "liquidity");
      const pulled = (v.market && v.market.change1hRaw !== null && v.market.change1hRaw <= -50) || (liq && /^(Under \$1 |Almost no)/.test(liq.text));
      if (w && w.level === "warn" && !pulled) {
        value = { mint, name: displayName({ symbol: v.token && v.token.symbol, name: (v.token && v.token.name) || (a.name || "").split(" / ")[0], mint }), createdAt: a.pool_created_at || null, withdraw: true };
        break;
      }
    }
    withdrawFound = { at: now(), value };
    return { value };
  }

  let fresh = null;
  async function freshToken() {
    if (fresh && now() - fresh.at < 5 * 60_000) return fresh.value;
    const r = await cg.get("/onchain/networks/" + NET + "/new_pools");
    if (!r.ok || !r.json || !Array.isArray(r.json.data)) return null;
    for (const d of r.json.data) {
      const a = d.attributes || {};
      const id = d.relationships && d.relationships.base_token && d.relationships.base_token.data && d.relationships.base_token.data.id;
      const mint = id ? String(id).replace(/^solana_/, "") : "";
      if (!validMint(mint) || mint === "So11111111111111111111111111111111111111112") continue;
      if (!(Number(a.reserve_in_usd) > 0)) continue;
      fresh = { at: now(), value: { mint, name: displayName({ symbol: (a.name || "").split(" / ")[0] || null, name: null, mint }), createdAt: a.pool_created_at || null } };
      return fresh.value;
    }
    return null;
  }

  // Per-IP daily share of upstream lookups, counted in D1 so it holds across Worker instances.
  // Behind the Vercel proxy every request arrives from Vercel, so the real client IP is taken from x-client-ip, and
  // only when the request proves it came through the proxy with the shared secret.
  function clientIp(request) {
    const h = request.headers;
    if (proxySecret && safeEqual(h.get("x-exit-proxy-secret"), proxySecret) && h.get("x-client-ip")) return h.get("x-client-ip").slice(0, 64);
    return h.get("cf-connecting-ip") || "unknown";
  }

  async function ipAllowed(ip) {
    try {
      const n = await store.bumpUsage("ip:" + new Date(now()).toISOString().slice(0, 10) + ":" + ip);
      return n <= ipDailyCap;
    } catch {
      return true;
    }
  }

  // Real depth: the quote-token side of each pool (the USD reserve alone can be inflated by a few tiny trades).
  async function withDepth(plist) {
    const addrs = plist.slice(0, 20).map((p) => p.address).filter((a) => validMint(a));
    if (!addrs.length) return "none";
    const m = await cg.get("/onchain/networks/" + NET + "/pools/multi/" + addrs.join(",") + "?include_composition=true");
    if (m.budget) return "busy";
    if (m.ok && m.json && Array.isArray(m.json.data)) {
      const q = new Map(m.json.data.map((d) => [d.attributes && d.attributes.address, d.attributes && d.attributes.quote_token_liquidity_usd]));
      for (const p of plist) {
        const x = q.get(p.address);
        p.quoteLiqUsd = x === undefined || x === null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x);
      }
    }
    return "ok";
  }

  // Last 3 hours of 5-minute closes for the main pool. Cached 5 minutes per pool; a failure just leaves the chart out.
  const sparkCache = new Map();
  async function sparkline(pool) {
    const hit = sparkCache.get(pool);
    if (hit && now() - hit.at < 5 * 60_000) return hit.value;
    const r = await cg.get("/onchain/networks/" + NET + "/pools/" + pool + "/ohlcv/minute?aggregate=5&limit=36");
    let value = null;
    const list = r.ok && r.json && r.json.data && r.json.data.attributes && r.json.data.attributes.ohlcv_list;
    if (Array.isArray(list) && list.length >= 2) {
      const closes = [...list].sort((a, b) => a[0] - b[0]).map((c) => Number(c[4])).filter((x) => Number.isFinite(x));
      if (closes.length >= 2) value = closes;
    }
    if (!r.budget) {
      sparkCache.set(pool, { at: now(), value });
      if (sparkCache.size > 500) sparkCache.clear();
    }
    return value;
  }

  async function fetchVerdict(mint, ip) {
    const hit = verdictCache.get(mint);
    if (hit && now() - hit.at < (hit.value.notFound ? NEGATIVE_TTL_MS : VERDICT_TTL_MS)) return hit.value;
    if (ip !== null && !(await ipAllowed(ip))) return { limited: true };
    const [info, pools] = await Promise.all([cg.get("/onchain/networks/" + NET + "/tokens/" + mint + "/info"), cg.get("/onchain/networks/" + NET + "/tokens/" + mint + "/pools")]);
    if (info.budget || pools.budget) return { busy: true };
    if (info.status === 404) {
      verdictCache.set(mint, { at: now(), value: { notFound: true } });
      return { notFound: true };
    }
    if (!info.ok || !pools.ok) return { upstream: true };
    const parsed = parseInfo(info.json);
    if (!parsed) return { upstream: true };
    const plist = parseTokenPools(pools.json);
    if ((await withDepth(plist)) === "busy") return { busy: true };
    let verdict = buildVerdict({ info: parsed, pools: plist, now: now() });
    // For a PumpSwap main pool, read who created it on chain (cached with the verdict).
    const topPool = plist.find((p) => p.address === verdict.pool);
    if (topPool && topPool.dex === "pumpswap" && verdict.checks.some((l) => l.id === "withdraw")) {
      verdict = buildVerdict({ info: parsed, pools: plist, lp: await lpCheck({ pool: topPool.address, mint }), now: now() });
    }
    if (verdict.market && verdict.pool) verdict.market.spark = await sparkline(verdict.pool);
    const value = { verdict };
    verdictCache.set(mint, { at: now(), value });
    if (verdictCache.size > 500) verdictCache.clear();
    return value;
  }

  return async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    try {
      if (path === "/v1/health") return j(200, { ok: true });

      if (path === "/v1/nonce" && method === "GET") {
        const nonce = randomNonce();
        const exp = now() + NONCE_TTL_MS;
        await store.issueNonce(nonce, exp);
        return j(200, { nonce, expiresAt: new Date(exp).toISOString(), domain: siwsDomain });
      }

      if (path === "/v1/register" && method === "POST") {
        let b;
        try { b = await request.json(); } catch { return j(400, { error: "bad_json" }); }
        if (!b || !validAddress(b.address) || !validSignedMessage(b.signedMessage) || !validSignature(b.signature) || !validFcmToken(b.fcmToken)) return j(400, { error: "bad_request" });
        let message, signature;
        try { ({ message, signature } = unwrapSigned(unb64(b.signedMessage), unb64(b.signature))); } catch { return j(400, { error: "bad_encoding" }); }
        const r = await verifySiws({ address: b.address, message, signature, expectedDomain: siwsDomain, consumeNonce: (n) => store.consumeNonce(n, now()), now: now() });
        if (!r.ok) {
          console.log(JSON.stringify({ register_failed: r.reason }));
          return j(401, { error: "siws_failed", reason: r.reason });
        }
        await store.upsertDevice(r.address, b.fcmToken, now());
        return j(200, { address: r.address, session: await signSession(secret, r.address, now() + SESSION_TTL_MS) });
      }

      if ((path === "/v1/fresh" || path === "/v1/fresh/withdraw") && method === "GET") {
        if (limited(clientIp(request))) return j(429, { error: "rate_limited" });
        if (path === "/v1/fresh/withdraw") {
          const w = await withdrawToken(clientIp(request));
          if (w.error === "limited") return j(429, { error: "daily_limit" });
          if (w.error === "busy") return j(503, { error: "busy" });
          if (w.error) return j(502, { error: "upstream" });
          return w.value ? j(200, w.value) : j(404, { error: "none_live" });
        }
        const f = await freshToken();
        return f ? j(200, f) : j(502, { error: "upstream" });
      }

      const vm = /^\/v1\/verdict\/([^/]+)$/.exec(path);
      if (vm && method === "GET") {
        const mint = decodeURIComponent(vm[1]);
        if (!validMint(mint)) return j(400, { error: "bad_mint" });
        if (limited(clientIp(request))) return j(429, { error: "rate_limited" });
        const r = await fetchVerdict(mint, clientIp(request));
        if (r.limited) return j(429, { error: "daily_limit" });
        if (r.busy) return j(503, { error: "busy" });
        if (r.notFound) return j(404, { error: "not_found" });
        if (r.upstream) return j(502, { error: "upstream" });
        return j(200, r.verdict);
      }

      const sess = await session(request);
      const needs = path === "/v1/watches" || path === "/v1/watch" || path.startsWith("/v1/watch/") || path === "/v1/test-alert" || path === "/v1/device-token" || path === "/v1/me" || path === "/v1/widget";
      if (needs && !sess) return j(401, { error: "unauthorized" });

      if (path === "/v1/me" && method === "GET") {
        if (limited(clientIp(request))) return j(429, { error: "rate_limited" });
        const sgt = await isSgt(sess.address);
        return j(200, { sgt, maxWatches: sgt ? MAX_WATCHES_SGT : MAX_WATCHES, fastChecks: sgt });
      }

      // Home-screen widget: the 3 most recent watches with their cached verdict and the watcher's own liquidity history.
      // Verdicts come from the same cache and budget as the card; the liquidity change costs no upstream call.
      if (path === "/v1/widget" && method === "GET") {
        if (limited(clientIp(request))) return j(429, { error: "rate_limited" });
        const watches = (await store.listWatches(sess.address)).slice(0, 3);
        const verdicts = new Map();
        const states = new Map();
        for (const w of watches) {
          const r = await fetchVerdict(w.mint, clientIp(request));
          if (r && r.verdict) verdicts.set(w.mint, r.verdict);
          states.set(w.pool, await store.getState(w.pool));
        }
        return j(200, { items: shapeWidget({ watches, verdicts, states }), at: new Date(now()).toISOString() });
      }

      if (path === "/v1/watches" && method === "GET") return j(200, { watches: await store.listWatches(sess.address) });

      if (path === "/v1/watch" && method === "POST") {
        let b;
        try { b = await request.json(); } catch { return j(400, { error: "bad_json" }); }
        if (!b || !validMint(b.mint)) return j(400, { error: "bad_mint" });
        const cap = (await isSgt(sess.address)) ? MAX_WATCHES_SGT : MAX_WATCHES;
        if ((await store.countWatches(sess.address)) >= cap) return j(429, { error: "watch_limit" });
        const p = await cg.get("/onchain/networks/" + NET + "/tokens/" + b.mint + "/pools");
        if (!p.ok) return j(502, { error: "upstream" });
        const pools = parseTokenPools(p.json);
        if (!pools.length) return j(404, { error: "no_pool" });
        if ((await withDepth(pools)) === "busy") return j(503, { error: "busy" });
        const main = mainPool(pools);
        // The list label never stands on a bare glyph like "(R)": use the cached verdict's token when we have it.
        const cached = verdictCache.get(b.mint);
        const tok = cached && cached.value && cached.value.verdict && cached.value.verdict.token;
        const label = displayName({ symbol: tok ? tok.symbol : (main.name || "").split(" / ")[0] || null, name: tok ? tok.name : null, mint: b.mint });
        await store.addWatch(sess.address, b.mint, main.address, label);
        return j(200, { ok: true, mint: b.mint, pool: main.address });
      }

      const dm = /^\/v1\/watch\/([^/]+)$/.exec(path);
      if (dm && method === "DELETE") {
        await store.removeWatch(sess.address, decodeURIComponent(dm[1]));
        return j(200, { ok: true });
      }

      if (path === "/v1/device-token" && method === "POST") {
        let b;
        try { b = await request.json(); } catch { return j(400, { error: "bad_json" }); }
        if (!b || !validFcmToken(b.fcmToken)) return j(400, { error: "bad_request" });
        await store.upsertDevice(sess.address, b.fcmToken, now());
        return j(200, { ok: true });
      }

      if (path === "/v1/test-alert" && method === "POST") {
        const d = await store.getDevice(sess.address);
        if (!d) return j(404, { error: "no_device" });
        // A real alert carries a token and opens its verdict when tapped: the first token you watch, else the newest one.
        const first = (await store.listWatches(sess.address))[0];
        let target = first ? { mint: first.mint, pool: first.pool, label: first.label } : null;
        if (!target) {
          const f = await freshToken();
          if (f) target = { mint: f.mint, pool: "", label: f.name };
        }
        const label = (target && target.label ? String(target.label).split(" / ")[0] : "") || "this token";
        const r = await push.send(d.fcmToken, {
          title: "Test: liquidity is leaving",
          body: "A real alert for " + label + " reads like this, with the numbers. Tap to open its verdict.",
          data: { kind: "test", ...(target ? { mint: target.mint, pool: target.pool } : {}) },
        });
        return r.ok ? j(200, { sent: true }) : j(502, { error: "push_failed", unregistered: !!r.unregistered });
      }

      return j(404, { error: "not_found" });
    } catch (e) {
      return j(500, { error: "internal" });
    }
  };
}
