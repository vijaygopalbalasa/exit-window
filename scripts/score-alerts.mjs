// Scores each logged alert against what the pool's price did afterwards (CoinGecko onchain OHLCV, 1-minute candles).
// Usage: COINGECKO_API_KEY=... node scripts/score-alerts.mjs data/fresh-watch.jsonl [kind]
import { readFileSync } from "node:fs";
const KEY = process.env.COINGECKO_API_KEY;
const BASE = "https://pro-api.coingecko.com/api/v3/onchain/networks/solana";
const get = async (p) => { try { const r = await fetch(BASE + p, { headers: { "x-cg-pro-api-key": KEY } }); return r.ok ? r.json() : null; } catch { return null; } };

export async function candles(pool, endSec, limit = 120) {
  const j = await get("/pools/" + pool + "/ohlcv/minute?aggregate=1&limit=" + limit + "&before_timestamp=" + endSec + "&currency=usd&token=base");
  const list = j && j.data && j.data.attributes && j.data.attributes.ohlcv_list;
  if (!Array.isArray(list)) return null;
  return list.map(([ts, o, h, l, c, v]) => ({ ts, o: +o, h: +h, l: +l, c: +c, v: +v })).sort((a, b) => a.ts - b.ts);
}

// What happened after t0 (seconds): did the price lose half its value within 60 minutes, and when.
export function outcome(cs, t0) {
  const before = cs.filter((c) => c.ts <= t0);
  const after = cs.filter((c) => c.ts > t0 && c.ts <= t0 + 3600);
  if (!before.length || after.length < 5) return null;
  const p0 = before[before.length - 1].c;
  if (!(p0 > 0)) return null;
  const recentHigh = Math.max(...before.filter((c) => c.ts > t0 - 900).map((c) => c.h));
  const at = (min) => { const c = after.filter((x) => x.ts <= t0 + min * 60); return c.length ? c[c.length - 1].c : null; };
  const crashAt = after.find((c) => c.l <= 0.5 * p0);
  const priorCrash = recentHigh > 0 && p0 <= 0.5 * recentHigh; // already down 50% from the 15-minute high when we alerted
  return { p0, recentHigh, priorCrash, crash60: !!crashAt, leadMin: crashAt ? Math.round((crashAt.ts - t0) / 60) : null, ch30: at(30) === null ? null : at(30) / p0 - 1, ch60: at(60) === null ? null : at(60) / p0 - 1 };
}

const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);

if (process.argv[1].endsWith("score-alerts.mjs")) {
  const kind = process.argv[3];
  const alerts = readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.event === "alert" && (!kind || e.kind === kind));
  const seen = new Set();
  const first = alerts.filter((a) => { const k = a.pool + a.kind; if (seen.has(k)) return false; seen.add(k); return true; });
  const rows = [];
  for (const a of first) {
    const t0 = Math.floor(Date.parse(a.t) / 1000);
    const cs = await candles(a.pool, t0 + 3700, 150);
    const o = cs ? outcome(cs, t0) : null;
    rows.push({ a, o });
  }
  const scored = rows.filter((r) => r.o);
  const out = {
    alerts: first.length, scored: scored.length, unscorable: first.length - scored.length,
    crash60: scored.filter((r) => r.o.crash60).length,
    alreadyDownBefore: scored.filter((r) => r.o.priorCrash).length,
    leadMedianMin: median(scored.filter((r) => r.o.crash60).map((r) => r.o.leadMin)),
    ch60Median: median(scored.map((r) => r.o.ch60).filter((x) => x !== null)),
    byKind: Object.fromEntries([...new Set(first.map((a) => a.kind))].map((k) => { const s = scored.filter((r) => r.a.kind === k); return [k, { n: s.length, crash60: s.filter((r) => r.o.crash60).length }]; })),
  };
  console.log(JSON.stringify(out, null, 1));
  console.log(JSON.stringify(rows.map((r) => ({ name: r.a.name, kind: r.a.kind, dex: r.a.dex, o: r.o && { ...r.o, p0: undefined, recentHigh: undefined } })).slice(0, 60)));
}
