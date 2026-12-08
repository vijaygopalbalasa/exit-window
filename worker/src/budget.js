// Daily call budget for the CoinGecko key. 500k calls must last through judging, so verdict lookups and the
// watcher each get a capped number of calls per UTC day. Over the cap a call is refused here, never sent.
export function budgeted({ cg, store, bucket, cap, now = Date.now }) {
  return {
    async get(path) {
      let n = 0;
      try {
        n = await store.bumpUsage(bucket + ":" + new Date(now()).toISOString().slice(0, 10));
      } catch {
        n = 0; // a broken meter must not silence alerts
      }
      if (n > cap) return { ok: false, status: 429, json: null, budget: true };
      return cg.get(path);
    },
  };
}
