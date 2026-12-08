// The only place a CoinGecko key is used. Paths are allowlisted to Solana onchain reads.
const ALLOWED = /^\/onchain\/networks\/solana\/(tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}(\/info|\/pools|\/top_holders)?|pools\/multi\/[1-9A-HJ-NP-Za-km-z,]{32,2000}|pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/ohlcv\/minute|new_pools)(\?[a-z_=0-9&,]*)?$/;

export function makeCg({ base = "https://pro-api.coingecko.com/api/v3", header = "x-cg-pro-api-key", key, fetchFn = fetch }) {
  return {
    async get(path) {
      if (!ALLOWED.test(path)) return { ok: false, status: 400, json: null };
      try {
        const r = await fetchFn(base + path, { headers: { accept: "application/json", ...(key ? { [header]: key } : {}) } });
        let json = null;
        if (r.ok) json = await r.json();
        return { ok: r.ok, status: r.status, json };
      } catch {
        return { ok: false, status: 0, json: null };
      }
    },
  };
}
