// Log-only watcher over fresh Solana pools, using the same signal code as the Worker.
// Purpose: show real alerts from real data (no push, nothing posted). Key is read from the environment.
// Usage: COINGECKO_API_KEY=... node scripts/fresh-watch.mjs [outFile]
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { poolSnapshot } from "../worker/src/normalize.js";
import { newState, evaluatePool } from "../worker/src/signals.js";
import { MULTI_QUERY } from "../worker/src/watcher.js";

const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) { console.error("set COINGECKO_API_KEY"); process.exit(1); }
const BASE = "https://pro-api.coingecko.com/api/v3";
const OUT = process.argv[2] || "logs/fresh-watch.jsonl";
mkdirSync(dirname(OUT), { recursive: true });
const CAP_AMM = 40, CAP_CURVE = 30, TICK_MS = 60_000, MAX_AGE_MS = 6 * 3_600_000;
const KEEP_FOLLOW_MS = 2 * 3_600_000;

const log = (o) => appendFileSync(OUT, JSON.stringify({ t: new Date().toISOString(), ...o }) + "\n");
async function get(path) {
  try {
    const r = await fetch(BASE + path, { headers: { accept: "application/json", "x-cg-pro-api-key": KEY } });
    return { ok: r.ok, status: r.status, json: r.ok ? await r.json() : null };
  } catch { return { ok: false, status: 0, json: null }; }
}

const watched = new Map(); // pool -> {state, dex, name, addedAt, curve}
async function discover() {
  for (const page of [1, 2, 3]) {
    const r = await get("/onchain/networks/solana/new_pools?page=" + page);
    if (!r.ok) continue;
    for (const p of r.json.data) {
      const a = p.attributes, dex = p.relationships.dex.data.id;
      const curve = dex === "pump-fun" || dex === "raydium-launchlab" || dex === "stonkfun";
      const n = [...watched.values()].filter((w) => w.curve === curve).length;
      if (watched.has(a.address) || n >= (curve ? CAP_CURVE : CAP_AMM)) continue;
      if (!curve && Number(a.reserve_in_usd) < 1000) continue;
      watched.set(a.address, { state: newState(), dex, name: a.name, addedAt: Date.now(), curve });
    }
  }
}

let tickNo = 0;
async function tick() {
  tickNo++;
  if (tickNo % 5 === 1) await discover();
  for (const [addr, w] of watched) if (Date.now() - w.addedAt > MAX_AGE_MS && !(w.alertedAt && Date.now() - w.alertedAt < KEEP_FOLLOW_MS)) watched.delete(addr);
  const addrs = [...watched.keys()];
  let ok = 0, gaps = 0, alerts = 0;
  for (let i = 0; i < addrs.length; i += 30) {
    const chunk = addrs.slice(i, i + 30);
    const r = await get("/onchain/networks/solana/pools/multi/" + chunk.join(",") + MULTI_QUERY);
    if (!r.ok) { gaps += chunk.length; continue; }
    const by = new Map(r.json.data.map((d) => [d.attributes.address, d]));
    for (const a of chunk) {
      const snap = poolSnapshot(by.get(a), Date.now());
      const w = watched.get(a);
      if (!snap) { gaps++; continue; }
      ok++;
      // Every pool every 5th tick (baseline for false negatives) and every alerted pool for 2 hours (what happened after).
      const following = w.alertedAt && Date.now() - w.alertedAt < 2 * 3_600_000;
      if (following || tickNo % 5 === 0) log({ event: "snap", pool: a, dex: w.dex, name: w.name, followUp: !!following, reserveUsd: snap.reserveUsd, quoteBal: snap.quoteBal, quoteLiqUsd: snap.quoteLiqUsd, priceUsd: snap.priceUsd, tx15: snap.tx && snap.tx.m15 ? snap.tx.m15.buys + snap.tx.m15.sells : null });
      const res = evaluatePool(w.state, snap);
      w.state = res.state;
      for (const al of res.alerts) { alerts++; w.alertedAt = w.alertedAt || Date.now(); log({ event: "alert", pool: a, dex: w.dex, name: w.name, ...al, reserveUsd: snap.reserveUsd, quoteBal: snap.quoteBal }); }
    }
  }
  log({ event: "tick", n: tickNo, watching: addrs.length, ok, gaps, alerts });
}

log({ event: "start", capAmm: CAP_AMM, capCurve: CAP_CURVE });
await tick();
setInterval(() => tick().catch((e) => log({ event: "error", msg: String(e) })), TICK_MS);
