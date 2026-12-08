// Turns CoinGecko onchain responses into the small flat shapes the signal and verdict code uses.
// A missing field is null, never 0: a failed or partial read must not look like "liquidity is gone".

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const WINDOWS = ["m5", "m15", "m30", "h1", "h6", "h24"];

function byWindow(obj, pick) {
  const out = {};
  for (const w of WINDOWS) out[w] = obj && obj[w] !== undefined ? pick(obj[w]) : null;
  return out;
}

export function poolSnapshot(resource, ts) {
  const a = resource && resource.attributes;
  if (!a) return null;
  const quoteBal = num(a.quote_token_balance);
  const baseBal = num(a.base_token_balance);
  const reserveUsd = num(a.reserve_in_usd);
  if (quoteBal === null || baseBal === null || reserveUsd === null || !a.address) return null;
  const rel = resource.relationships || {};
  const strip = (id) => (id ? String(id).replace(/^solana_/, "") : null);
  const ld = a.launchpad_details || {};
  return {
    pool: a.address,
    ts,
    createdAt: a.pool_created_at || null,
    baseMint: strip(rel.base_token && rel.base_token.data && rel.base_token.data.id),
    quoteMint: strip(rel.quote_token && rel.quote_token.data && rel.quote_token.data.id),
    quoteBal,
    baseBal,
    reserveUsd,
    quoteLiqUsd: num(a.quote_token_liquidity_usd),
    dex: (rel.dex && rel.dex.data && rel.dex.data.id) || null,
    priceUsd: num(a.base_token_price_usd),
    tx: byWindow(a.transactions, (t) => ({ buys: num(t.buys), sells: num(t.sells), buyers: num(t.buyers), sellers: num(t.sellers) })),
    sellVol: byWindow(a.sell_volume_usd, num),
    buyVol: byWindow(a.buy_volume_usd, num),
    graduated: ld.completed === true,
    migratedTo: ld.migrated_destination_pool_address || null,
  };
}

const authority = (v) => (v === "no" ? false : v === "yes" ? true : null);

export function parseInfo(json) {
  const a = json && json.data && json.data.attributes;
  if (!a) return null;
  const h = a.holders && a.holders.distribution_percentage;
  return {
    mint: a.address,
    name: a.name || null,
    symbol: a.symbol || null,
    imageUrl: a.image_url || null,
    mintAuthority: authority(a.mint_authority),
    freezeAuthority: authority(a.freeze_authority),
    honeypot: a.is_honeypot || "unknown",
    gtScore: num(a.gt_score),
    top10Pct: h ? num(h.top_10) : null,
    holderCount: a.holders ? num(a.holders.count) : null,
    devHoldingPct: num(a.developer_holding_percentage),
    graduated: a.launchpad_details ? a.launchpad_details.completed === true : null,
  };
}

export function parseHolders(json) {
  const list = json && json.data && json.data.attributes && json.data.attributes.holders;
  if (!Array.isArray(list)) return null;
  return list.map((h) => ({ rank: h.rank, address: h.address, pct: num(h.percentage), amount: num(h.amount) })).filter((h) => h.pct !== null);
}
