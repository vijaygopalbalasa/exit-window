import { readFileSync } from "node:fs";
export const fx = (n) => JSON.parse(readFileSync(new URL("./fixtures/" + n, import.meta.url), "utf8"));

export function memStore() {
  const s = {
    nonces: new Map(), devices: new Map(), watches: [], tokensDropped: [],
    async issueNonce(n, exp) { s.nonces.set(n, { exp, used: false }); },
    async consumeNonce(n, now) { const r = s.nonces.get(n); if (!r || r.used || r.exp < now) return false; r.used = true; return true; },
    async upsertDevice(address, fcmToken) { s.devices.set(address, { ...(s.devices.get(address) || {}), address, fcmToken }); },
    async getDevice(address) { return s.devices.get(address) ?? null; },
    async setSgt(address, sgt, ts) { const d = s.devices.get(address); if (d) { d.sgt = sgt ? 1 : 0; d.sgtCheckedAt = ts; } },
    async addWatch(address, mint, pool, label) { s.watches = s.watches.filter((w) => !(w.address === address && w.mint === mint)); s.watches.push({ address, mint, pool, label }); },
    async removeWatch(address, mint) { s.watches = s.watches.filter((w) => !(w.address === address && w.mint === mint)); },
    async listWatches(address) { return s.watches.filter((w) => w.address === address); },
    usage: new Map(),
    async bumpUsage(bucket) { s.usage.set(bucket, (s.usage.get(bucket) || 0) + 1); return s.usage.get(bucket); },
    async countWatches(address) { return s.watches.filter((w) => w.address === address).length; },
  };
  return s;
}
