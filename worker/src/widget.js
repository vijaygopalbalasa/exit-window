// Shapes the home-screen widget list from data the Worker already holds: the user's watches, their cached verdicts
// and the watcher's own pool history. No upstream call is made here.

import { displayName } from "./label.js";

const RANK = { bad: 0, warn: 1, unknown: 2, note: 3, ok: 3 };
const MIN_WINDOW_MS = 2 * 60_000;

// Change in the quote-token balance across the watcher's reference window (about 15 minutes), or null.
export function liquidityChange(state) {
  const h = state && Array.isArray(state.history) ? state.history : [];
  const last = h[h.length - 1];
  if (!last || !(last.quoteBal >= 0)) return null;
  const first = h.find((x) => x.quoteMint === last.quoteMint && x.quoteBal > 0);
  if (!first || first === last || last.ts - first.ts < MIN_WINDOW_MS) return null;
  return { pct: Math.round((last.quoteBal / first.quoteBal - 1) * 100), windowMin: Math.round((last.ts - first.ts) / 60_000) };
}

const shortMint = (m) => (m.length > 12 ? m.slice(0, 4) + "..." + m.slice(-4) : m);

export function shapeWidget({ watches, verdicts, states, limit = 3 }) {
  const items = watches.map((w) => {
    const v = verdicts.get(w.mint) || null;
    const lc = liquidityChange(states.get(w.pool) || null);
    const level = v && RANK[v.level] !== undefined ? v.level : "unknown";
    const label = w.label ? String(w.label).split(" / ")[0] : null;
    const name = v && v.token && (v.token.symbol || v.token.name) ? displayName({ symbol: v.token.symbol, name: v.token.name, mint: w.mint }) : label || shortMint(w.mint);
    return { mint: w.mint, name, level, headline: v ? v.headline : "Not checked yet", liqChangePct: lc ? lc.pct : null, windowMin: lc ? lc.windowMin : null };
  });
  items.sort((a, b) => RANK[a.level] - RANK[b.level] || (a.liqChangePct ?? 0) - (b.liqChangePct ?? 0));
  return items.slice(0, limit);
}
