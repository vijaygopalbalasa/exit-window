// Scores each liquidity_drop alert in a fresh-watch log against the pool's own balances 30 and 60 minutes later.
// Uses the follow-up snapshots the watcher logs for every alerted pool (every minute for 2 hours).
// Usage: node scripts/score-followup.mjs logs/fresh-watch-2.jsonl
import { readFileSync } from "node:fs";

const rows = readFileSync(process.argv[2] || "logs/fresh-watch-2.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const ms = (r) => Date.parse(r.t);
const end = Math.max(...rows.map(ms));
const snaps = new Map();
for (const r of rows) if (r.event === "snap" && Number.isFinite(r.quoteBal)) { (snaps.get(r.pool) || snaps.set(r.pool, []).get(r.pool)).push(r); }
for (const list of snaps.values()) list.sort((a, b) => ms(a) - ms(b));
const nearest = (pool, t, tol = 4 * 60_000) => {
  const list = snaps.get(pool) || [];
  let best = null;
  for (const s of list) if (Math.abs(ms(s) - t) <= tol && (!best || Math.abs(ms(s) - t) < Math.abs(ms(best) - t))) best = s;
  return best;
};
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);

const firstDrop = new Map();
for (const r of rows) if (r.event === "alert" && r.kind === "liquidity_drop" && !firstDrop.has(r.pool)) firstDrop.set(r.pool, r);

const out = { alerts: firstDrop.size, pulled95: 0, partial: 0, partialScorable60: 0, partialHit: 0, partialFalse: 0, partialUnclear: 0, partialNotYet60: 0, leadMin: [], noDataAt60: 0, detail: [] };
for (const [pool, a] of firstDrop) {
  const t0 = ms(a);
  const drop = a.data.dropPct;
  if (drop >= 95) { out.pulled95++; continue; }
  out.partial++;
  if (end - t0 < 60 * 60_000) { out.partialNotYet60++; continue; }
  const s0 = nearest(pool, t0, 2 * 60_000) || { quoteBal: a.quoteBal, priceUsd: null };
  const s30 = nearest(pool, t0 + 30 * 60_000), s60 = nearest(pool, t0 + 60 * 60_000);
  if (!s60 || !(s0.quoteBal > 0)) { out.noDataAt60++; continue; }
  out.partialScorable60++;
  const liq = (s) => (s ? s.quoteBal / s0.quoteBal : null);
  const px = (s) => (s && s0.priceUsd > 0 ? s.priceUsd / s0.priceUsd : null);
  // Hit: the pool lost at least half of what was left at alert time, or the price halved, within 60 minutes.
  const list = snaps.get(pool) || [];
  const hitSnap = list.find((s) => ms(s) > t0 && ms(s) <= t0 + 60 * 60_000 && (s.quoteBal <= 0.5 * s0.quoteBal || (s0.priceUsd > 0 && s.priceUsd <= 0.5 * s0.priceUsd)));
  const calm = liq(s60) > 0.8 && (px(s60) === null || px(s60) > 0.8);
  if (hitSnap) { out.partialHit++; out.leadMin.push(Math.round((ms(hitSnap) - t0) / 60_000)); }
  else if (calm) out.partialFalse++;
  else out.partialUnclear++;
  out.detail.push({ pool: pool.slice(0, 6), dex: a.dex, dropAtAlert: drop, liq30: liq(s30) && +liq(s30).toFixed(2), liq60: +liq(s60).toFixed(2), px30: px(s30) && +px(s30).toFixed(2), px60: px(s60) && +px(s60).toFixed(2), hitMin: hitSnap ? Math.round((ms(hitSnap) - t0) / 60_000) : null });
}
// Baseline: pools that never alerted, observed for at least 60 minutes, share that lost half their quote balance in any 60 minutes.
let base = 0, baseHit = 0;
for (const [pool, list] of snaps) {
  if (firstDrop.has(pool) || ms(list[list.length - 1]) - ms(list[0]) < 60 * 60_000) continue;
  base++;
  const lost = list.some((s, i) => list.slice(i + 1).some((u) => ms(u) - ms(s) <= 60 * 60_000 && s.quoteBal > 0 && u.quoteBal <= 0.5 * s.quoteBal));
  if (lost) baseHit++;
}
out.medianLeadMin = median(out.leadMin);
out.baseline = { poolsObservedAtLeast60min: base, lostHalfIn60min: baseHit };
out.observedUntil = new Date(end).toISOString();
console.log(JSON.stringify(out, null, 1));
