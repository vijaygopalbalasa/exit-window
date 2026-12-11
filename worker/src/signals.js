// Leading-signal rules for a watched pool. Pure functions: state in, state and alerts out.
// The watcher polls about once a minute, so these are early warnings, never "instant".

export const DEFAULTS = {
  windowMs: 15 * 60_000, // reference window for the liquidity high-water mark
  liqDropPct: 0.3, // quote-token balance fell this much from the window high
  goneFrac: 0.05, // since watching began: alert once when the quote balance is under this share of its peak
  minLiqUsd: 500, // ignore dust pools
  confirmTicks: 2, // a condition must hold this many consecutive reads
  cooldownMs: 30 * 60_000, // per alert kind
  sellRatio: 0.7, // sells / (buys + sells) over 15 minutes
  sellMinTx: 30,
  sellMinUsd: 1000,
  sellVsBuy: 2,
  holderRelDrop: 0.2, // top-10 combined share fell by this fraction ...
  holderAbsDrop: 3, // ... and by at least this many percentage points of supply
};

export function newState() {
  return { history: [], pending: {}, lastAlertAt: {}, retired: false, peaks: {}, pulledReported: false };
}

const pct = (x) => Math.round(x * 100);

function cooled(state, kind, ts, cfg) {
  const last = state.lastAlertAt[kind];
  return last === undefined || ts - last >= cfg.cooldownMs;
}

export function evaluatePool(prev, snap, cfg = DEFAULTS) {
  if (!snap || prev.retired) return { state: prev, alerts: [] };
  const state = { history: prev.history.filter((h) => h.ts >= snap.ts - cfg.windowMs), pending: { ...prev.pending }, lastAlertAt: { ...prev.lastAlertAt }, retired: false, peaks: prev.peaks || {}, pulledReported: !!prev.pulledReported };
  const alerts = [];

  // Liquidity: compare the quote-token balance (not USD) to the best balance in the window,
  // so a move in the quote token's price cannot look like liquidity leaving.
  const refs = state.history.filter((h) => h.quoteMint === snap.quoteMint);
  let ref = null;
  for (const h of refs) if (!ref || h.quoteBal > ref.quoteBal) ref = h;
  const drop = ref && ref.quoteBal > 0 ? 1 - snap.quoteBal / ref.quoteBal : 0;
  // Bonding-curve pools hold almost no quote token, so only pools with real quote-side liquidity can lose it.
  const bigEnough = ref && ref.reserveUsd >= cfg.minLiqUsd && (ref.quoteLiqUsd === undefined || ref.quoteLiqUsd >= cfg.minLiqUsd / 2);

  const movedTo = snap.migratedTo && snap.migratedTo !== snap.pool ? snap.migratedTo : null;
  if (movedTo || ((snap.graduated || snap.migratedTo) && ref && drop >= 0.5 && bigEnough)) {
    state.retired = true;
    alerts.push({
      kind: "migrated",
      severity: "info",
      title: "Liquidity moved to a new pool",
      body: "This token graduated and its liquidity moved. Watching the new pool is the next step, not a rug signal.",
      data: { to: movedTo, from: snap.pool },
    });
    state.history = [...state.history, snap];
    return { state, alerts };
  }

  if (bigEnough && drop >= cfg.liqDropPct) state.pending.liq = (state.pending.liq || 0) + 1;
  else state.pending.liq = 0;
  if (state.pending.liq >= cfg.confirmTicks && cooled(state, "liquidity_drop", snap.ts, cfg)) {
    state.lastAlertAt.liquidity_drop = snap.ts;
    if (drop >= 0.95) state.pulledReported = true;
    alerts.push({
      kind: "liquidity_drop",
      severity: "high",
      title: drop >= 0.95 ? "Liquidity was pulled" : "Liquidity is leaving",
      body: drop >= 0.95 ? "About " + pct(drop) + "% of this pool's liquidity is gone. If you still hold it, selling may not be possible." : "Pool liquidity is down " + pct(drop) + "% in the last 15 minutes.",
      data: { pool: snap.pool, dropPct: pct(drop) },
    });
  }

  // Since watching began: the 15-minute window cannot see a pool drained slowly (or by steady dev selling), so keep the
  // peak quote balance for the whole watch and alert once when almost all of it is gone. A fast pull already raised
  // liquidity_drop and is not repeated here.
  // One peak per quote token, updated only from complete reads, so a bad or partial read can never lower or erase it.
  const peaks = { ...(prev.peaks || {}) };
  const okRead = !!snap.quoteMint && Number.isFinite(snap.quoteBal) && snap.quoteBal >= 0;
  if (okRead) {
    const old = peaks[snap.quoteMint];
    const usd = Number.isFinite(snap.quoteLiqUsd) ? snap.quoteLiqUsd : null;
    if (!old || snap.quoteBal > old.quoteBal) peaks[snap.quoteMint] = { quoteBal: snap.quoteBal, quoteLiqUsd: usd ?? (old ? old.quoteLiqUsd : null), ts: snap.ts };
    else if (usd !== null && (old.quoteLiqUsd === null || usd > old.quoteLiqUsd)) peaks[snap.quoteMint] = { ...old, quoteLiqUsd: usd };
  }
  state.peaks = peaks;
  const pk = okRead ? peaks[snap.quoteMint] : null;
  const peakBig = !!pk && Number.isFinite(pk.quoteLiqUsd) && pk.quoteLiqUsd >= cfg.minLiqUsd / 2;
  // A graduating curve empties its pool on purpose: that is a migration, never this alert.
  const goneNow = okRead && peakBig && !snap.graduated && !snap.migratedTo && pk.quoteBal > 0 && snap.quoteBal <= cfg.goneFrac * pk.quoteBal;
  if (goneNow) state.pending.gone = (state.pending.gone || 0) + 1;
  else state.pending.gone = 0;
  // Skipped only when a near-total pull was already reported; a smaller earlier drop does not silence it.
  if (state.pending.gone >= cfg.confirmTicks && state.lastAlertAt.liquidity_gone === undefined && !state.pulledReported) {
    state.lastAlertAt.liquidity_gone = snap.ts;
    alerts.push({
      kind: "liquidity_gone",
      severity: "high",
      title: "Liquidity is gone",
      body: "About " + pct(1 - snap.quoteBal / pk.quoteBal) + "% of this pool's liquidity has left since you started watching. If you still hold it, selling may not be possible.",
      data: { pool: snap.pool, dropPct: pct(1 - snap.quoteBal / pk.quoteBal) },
    });
  }

  // Sell pressure over 15 minutes, with a floor on trade count and dollars so a thin pool cannot trip it.
  const t = snap.tx && snap.tx.m15;
  const sv = snap.sellVol && snap.sellVol.m15;
  const bv = snap.buyVol && snap.buyVol.m15;
  let sellHit = false;
  if (t && t.buys !== null && t.sells !== null && sv !== null && sv !== undefined && bv !== null && bv !== undefined) {
    const total = t.buys + t.sells;
    sellHit = total >= cfg.sellMinTx && t.sells / total >= cfg.sellRatio && sv >= cfg.sellMinUsd && sv >= cfg.sellVsBuy * bv;
  }
  if (sellHit) state.pending.sell = (state.pending.sell || 0) + 1;
  else state.pending.sell = 0;
  if (state.pending.sell >= cfg.confirmTicks && cooled(state, "sell_pressure", snap.ts, cfg)) {
    state.lastAlertAt.sell_pressure = snap.ts;
    alerts.push({
      kind: "sell_pressure",
      severity: "high",
      title: "Heavy selling right now",
      body: pct(t.sells / (t.buys + t.sells)) + "% of the last 15 minutes of trades were sells, about $" + Math.round(sv) + " sold.",
      data: { pool: snap.pool, sells: t.sells, buys: t.buys, sellUsd: Math.round(sv) },
    });
  }

  state.history = [...state.history, snap];
  return { state, alerts };
}

// Compare the combined share of the top 10 holders between two reads. Wallet rotation keeps the total
// the same and does not alert; real selling shrinks it.
export function holderOutflow(before, after, cfg = DEFAULTS) {
  if (!Array.isArray(before) || !Array.isArray(after) || before.length < 10 || after.length < 10) return null;
  const sum = (l) => l.slice(0, 10).reduce((a, h) => a + (h.pct || 0), 0);
  const s0 = sum(before);
  const s1 = sum(after);
  const abs = s0 - s1;
  if (s0 <= 0 || abs < cfg.holderAbsDrop || abs / s0 < cfg.holderRelDrop) return null;
  return {
    kind: "holder_outflow",
    severity: "high",
    title: "Big holders are selling",
    body: "The top 10 holders went from " + s0.toFixed(1) + "% to " + s1.toFixed(1) + "% of supply.",
    data: { before: s0, after: s1 },
  };
}
