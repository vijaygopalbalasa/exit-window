// Lists young pools whose verdict is High risk with a live-authority or withdrawable-liquidity line. Key from env.
const KEY = process.env.COINGECKO_API_KEY;
const W = "https://exit-window-app.vercel.app";
const j = async (u, h) => { try { const r = await fetch(u, { headers: h }); return r.ok ? r.json() : null; } catch { return null; } };
// Be gentle with the public host: one call a second, at most MAX_LOOKUPS verdict lookups per run (the per-IP daily share is finite).
const MAX_LOOKUPS = 60;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let lookups = 0;
const out = [];
for (let page = 1; page <= 5 && lookups < MAX_LOOKUPS; page++) {
  const g = await j("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/new_pools?page=" + page, { "x-cg-pro-api-key": KEY });
  for (const p of (g && g.data) || []) {
    const mint = p.relationships.base_token.data.id.replace("solana_", "");
    const dex = p.relationships.dex.data.id;
    if (lookups >= MAX_LOOKUPS) break;
    lookups++;
    await pause(1000);
    const v = await j(W + "/v1/verdict/" + mint);
    if (!v || v.level !== "bad") continue;
    const flags = (v.lines || []).filter((l) => ["mint", "freeze", "withdraw"].includes(l.id) && l.level !== "ok");
    if (flags.some((l) => !/launch curve/.test(l.text))) out.push({ mint, name: p.attributes.name, dex, flags: flags.map((l) => l.id + ": " + l.text) });
  }
}
console.error("lookups: " + lookups);
console.log(JSON.stringify(out, null, 1));
