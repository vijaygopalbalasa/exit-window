// Day-1 coverage check: how complete is CoinGecko onchain data for tokens minted in the last hour?
// Usage: COINGECKO_API_KEY=... node scripts/coverage-check.mjs [poolCount]
// Output is aggregate counts only. The key is read from the environment and never printed.
const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) { console.error("set COINGECKO_API_KEY"); process.exit(1); }
const BASE = process.env.CG_BASE || "https://pro-api.coingecko.com/api/v3";
const HDR = process.env.CG_HEADER || "x-cg-pro-api-key";
const want = Number(process.argv[2] || 50);

async function get(path) {
  const r = await fetch(BASE + path, { headers: { accept: "application/json", [HDR]: KEY } });
  let j = null;
  try { j = await r.json(); } catch {}
  return { status: r.status, json: j };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pools = [];
for (let page = 1; pools.length < want && page <= 5; page++) {
  const r = await get("/onchain/networks/solana/new_pools?page=" + page);
  if (r.status !== 200) { console.log("new_pools page", page, "status", r.status); break; }
  pools.push(...r.json.data);
}
const sample = pools.slice(0, want);
const out = { pools: sample.length, ageMinMedian: null, info: {}, holders: {}, multi: {}, trades: {} };
const ages = sample.map((p) => (Date.now() - Date.parse(p.attributes.pool_created_at)) / 60000).sort((a, b) => a - b);
out.ageMinMedian = Math.round(ages[Math.floor(ages.length / 2)]);
out.ageMinRange = [Math.round(ages[0]), Math.round(ages[ages.length - 1])];

const tally = (o, k) => (o[k] = (o[k] || 0) + 1);
let launchpad = 0, dexes = {};
for (const p of sample) tally(dexes, p.relationships.dex.data.id);
out.dexes = dexes;

// batch pools/multi
const addrs = sample.map((p) => p.attributes.address);
for (let i = 0; i < addrs.length; i += 30) {
  const r = await get("/onchain/networks/solana/pools/multi/" + addrs.slice(i, i + 30).join(","));
  tally(out.multi, "status_" + r.status);
  if (r.status === 200) for (const d of r.json.data) { const a = d.attributes; tally(out.multi, a.quote_token_balance != null ? "has_balances" : "no_balances"); tally(out.multi, a.transactions && a.transactions.m5 ? "has_tx_m5" : "no_tx"); tally(out.multi, a.buy_volume_usd ? "has_buy_vol" : "no_buy_vol"); }
}

const examples = {};
for (const p of sample) {
  const mint = p.relationships.base_token.data.id.replace("solana_", "");
  const info = await get("/onchain/networks/solana/tokens/" + mint + "/info");
  tally(out.info, "status_" + info.status);
  if (info.status === 200) {
    const a = info.json.data.attributes;
    tally(out.info, "mint_authority_" + a.mint_authority);
    tally(out.info, "freeze_authority_" + a.freeze_authority);
    tally(out.info, "honeypot_" + a.is_honeypot);
    tally(out.info, a.holders ? "holders_present" : "holders_absent");
    tally(out.info, a.gt_score != null ? "gt_score_present" : "gt_score_absent");
    if (!examples.info) examples.info = info.json;
  }
  await sleep(150);
  const h = await get("/onchain/networks/solana/tokens/" + mint + "/top_holders?holders=10");
  tally(out.holders, "status_" + h.status);
  if (h.status === 200) {
    const list = h.json && h.json.data && h.json.data.attributes && h.json.data.attributes.holders;
    const n = Array.isArray(list) ? list.length : 0;
    tally(out.holders, !h.json || !h.json.data ? "data_null" : !h.json.data.attributes ? "no_attributes" : n >= 10 ? "ge10_holders" : n > 0 ? "some_holders" : "empty");
    if (!examples.holders && n) examples.holders = h.json;
  }
  await sleep(150);
  const t = await get("/onchain/networks/solana/pools/" + p.attributes.address + "/trades");
  tally(out.trades, "status_" + t.status);
  if (t.status === 200) { tally(out.trades, t.json.data.length ? "has_trades" : "no_trades"); if (!examples.trades && t.json.data.length) examples.trades = t.json; }
  await sleep(150);
}
console.log(JSON.stringify(out, null, 2));
if (process.env.SAVE_EXAMPLES) {
  const fs = await import("node:fs");
  fs.mkdirSync(process.env.SAVE_EXAMPLES, { recursive: true });
  for (const [k, v] of Object.entries(examples)) fs.writeFileSync(process.env.SAVE_EXAMPLES + "/live_" + k + ".json", JSON.stringify(v, null, 2));
}
