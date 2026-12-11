import { poolSnapshot, parseHolders } from "./normalize.js";
import { parseTokenPools } from "./verdict.js";
import { newState, evaluatePool, holderOutflow } from "./signals.js";

const BATCH = 30;
const NET = "solana";
// Balances and buy/sell volume are only returned with these flags.
export const MULTI_QUERY = "?include_composition=true&include_volume_breakdown=true";

const slim = (s) => ({ ts: s.ts, quoteMint: s.quoteMint, quoteBal: s.quoteBal, reserveUsd: s.reserveUsd, quoteLiqUsd: s.quoteLiqUsd });

async function notify({ store, push, devices, alert, mint, pool }) {
  // Every alert the watcher raises is kept (kind, mint, pool, how many phones), so a missed push can be traced later.
  if (store.logAlert) await store.logAlert({ mint, pool, kind: alert.kind, body: devices.length + " device(s): " + alert.title }).catch(() => {});
  for (const d of devices) {
    const data = { kind: alert.kind, mint, pool, ...Object.fromEntries(Object.entries(alert.data || {}).map(([k, v]) => [k, String(v)])) };
    const r = await push.send(d.fcmToken, { title: alert.title, body: alert.body, data });
    if (r && r.unregistered) await store.dropToken(d.fcmToken);
  }
}

async function followRetiredPool({ store, cg, push, w }) {
  const st = (await store.getState(w.pool)) || newState();
  const missing = (st.missing || 0) + 1;
  if (missing < 3) {
    await store.putState(w.pool, { ...st, missing });
    return;
  }
  const r = await cg.get("/onchain/networks/" + NET + "/tokens/" + w.mint + "/pools");
  if (!r.ok) {
    await store.putState(w.pool, { ...st, missing });
    return;
  }
  const next = parseTokenPools(r.json).find((p) => p.address !== w.pool);
  if (!next) {
    await store.putState(w.pool, { ...st, missing });
    return;
  }
  await store.repoint(w.pool, next.address);
  await notify({
    store,
    push,
    devices: w.devices,
    alert: { kind: "migrated", title: "Liquidity moved to a new pool", body: "This token's pool changed, so Exit Window is now watching its main pool.", data: { to: next.address } },
    mint: w.mint,
    pool: next.address,
  });
}

// One watcher pass. Called by the cron trigger every minute; `holders` adds the slower top-holder check.
// `fastOnly` is the extra half-minute pass for pools that a Seeker Genesis Token holder watches.
export async function tick({ store, cg, push, now, holders = false, fastOnly = false }) {
  let watched = await store.watchedPools();
  if (fastOnly) watched = watched.filter((w) => w.devices.some((d) => d.sgt));
  const summary = { polled: 0, alerts: 0, gaps: 0 };
  if (!watched.length) return summary;

  for (let i = 0; i < watched.length; i += BATCH) {
    const chunk = watched.slice(i, i + BATCH);
    const r = await cg.get("/onchain/networks/" + NET + "/pools/multi/" + chunk.map((w) => w.pool).join(",") + MULTI_QUERY);
    if (!r.ok || !r.json || !Array.isArray(r.json.data)) {
      summary.gaps += chunk.length;
      continue;
    }
    const byAddr = new Map(r.json.data.map((x) => [x.attributes && x.attributes.address, x]));
    for (const w of chunk) {
      const snap = poolSnapshot(byAddr.get(w.pool), now);
      if (!snap) {
        summary.gaps++;
        // The call worked but this pool is not in it: after three reads in a row it has been retired
        // (a bonding-curve pool that graduated), so move the watch to the token's deepest pool.
        if (!byAddr.has(w.pool)) await followRetiredPool({ store, cg, push, w });
        continue;
      }
      summary.polled++;
      const prev = (await store.getState(w.pool)) || newState();
      const { state, alerts } = evaluatePool({ ...prev, missing: 0 }, snap);
      await store.putState(w.pool, { ...state, missing: 0, history: state.history.map(slim) });
      for (const a of alerts) {
        summary.alerts++;
        await notify({ store, push, devices: w.devices, alert: a, mint: w.mint, pool: w.pool });
        if (a.kind === "migrated" && a.data && a.data.to) await store.repoint(w.pool, a.data.to);
      }
    }
  }

  if (holders && !fastOnly) {
    const seen = new Set();
    for (const w of watched) {
      if (seen.has(w.mint)) continue;
      seen.add(w.mint);
      const r = await cg.get("/onchain/networks/" + NET + "/tokens/" + w.mint + "/top_holders?holders=10");
      const list = r.ok ? parseHolders(r.json) : null;
      if (!list || list.length < 10) continue;
      const before = await store.getHolders(w.mint);
      await store.putHolders(w.mint, list);
      const a = holderOutflow(before, list);
      if (a) {
        summary.alerts++;
        const devices = watched.filter((x) => x.mint === w.mint).flatMap((x) => x.devices);
        const uniq = [...new Map(devices.map((d) => [d.fcmToken, d])).values()];
        await notify({ store, push, devices: uniq, alert: a, mint: w.mint, pool: w.pool });
      }
    }
  }
  return summary;
}
