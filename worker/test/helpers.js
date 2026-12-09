import { readFileSync } from "node:fs";
export const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));

export function memStore() {
  const s = {
    nonces: new Map(), devices: new Map(), watches: [], tokensDropped: [],
    async issueNonce(n, exp) { s.nonces.set(n, { exp, used: false }); },
    async consumeNonce(n, now) { const r = s.nonces.get(n); if (!r || r.used || r.exp < now) return false; r.used = true; return true; },
    async upsertDevice(address, fcmToken) { s.devices.set(address, { ...(s.devices.get(address) || {}), address, fcmToken }); },
    async getDevice(address) { return s.devices.get(address) ?? null; },
    sgtCache: new Map(),
    async getSgt(address) { return s.sgtCache.get(address) ?? null; },
    async setSgt(address, sgt, ts) { s.sgtCache.set(address, { sgt, checkedAt: ts }); },
    async addWatch(address, mint, pool, label) { s.watches = s.watches.filter((w) => !(w.address === address && w.mint === mint)); s.watches.push({ address, mint, pool, label }); },
    async removeWatch(address, mint) { s.watches = s.watches.filter((w) => !(w.address === address && w.mint === mint)); },
    async listWatches(address) { return s.watches.filter((w) => w.address === address); },
    states: new Map(),
    async getState(pool) { return s.states.get(pool) ?? null; },
    usage: new Map(),
    async bumpUsage(bucket) { s.usage.set(bucket, (s.usage.get(bucket) || 0) + 1); return s.usage.get(bucket); },
    async countWatches(address) { return s.watches.filter((w) => w.address === address).length; },
  };
  return s;
}
