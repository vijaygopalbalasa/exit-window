import { readFileSync } from "node:fs";
const KEY = process.env.COINGECKO_API_KEY;
const BASE = "https://pro-api.coingecko.com/api/v3/onchain/networks/solana";
const get = async (p) => { const r = await fetch(BASE + p, { headers: { "x-cg-pro-api-key": KEY } }); return r.ok ? r.json() : null; };
const ev = readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => JSON.parse(l));
const alerts = ev.filter((e) => e.event === "alert" && e.kind === "liquidity_drop");
const byPool = new Map(); for (const a of alerts) if (!byPool.has(a.pool)) byPool.set(a.pool, a);
const pools = [...byPool.keys()]; const now = new Map();
for (let i = 0; i < pools.length; i += 30) { const j = await get("/pools/multi/" + pools.slice(i, i + 30).join(",") + "?include_composition=true"); for (const d of (j && j.data) || []) now.set(d.attributes.address, d.attributes); }
const rows = pools.map((p) => { const a = byPool.get(p), n = now.get(p); const qNow = n ? Number(n.quote_token_balance) : null; const drop = a.data.dropPct;
  return { name: a.name, dex: a.dex, ageMin: Math.round((Date.now() - Date.parse(a.t)) / 60000), droppedAtAlertPct: drop, quoteAtAlert: a.quoteBal, quoteNow: qNow, nowVsAlert: qNow === null ? null : +(qNow / a.quoteBal).toFixed(3), reserveAtAlert: a.reserveUsd, reserveNow: n ? Number(n.reserve_in_usd) : null }; });
console.log(JSON.stringify(rows));
