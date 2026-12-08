// Would the "can the liquidity vanish in one transaction?" line have flagged the pools that were pulled?
// Reads a fresh-watch log, applies the same rules as worker/src/verdict.js, and reads PumpSwap creators on chain.
// Usage: node scripts/score-vanish.mjs logs/fresh-watch.jsonl
import { readFileSync } from "node:fs";
import { readPumpswapPool } from "../worker/src/lp.js";
import { poolAuthority } from "../worker/src/pda.js";

const rows = readFileSync(process.argv[2] || "logs/fresh-watch.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const pools = new Map(); // pool -> { dex, worstDrop }
for (const r of rows) if (r.pool && r.dex) {
  const p = pools.get(r.pool) || { dex: r.dex, worstDrop: 0 };
  if (r.event === "alert" && r.kind === "liquidity_drop") p.worstDrop = Math.max(p.worstDrop, r.data.dropPct);
  pools.set(r.pool, p);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flagged = (p) => p.flag === "warn";
for (const [addr, p] of pools) {
  if (p.dex === "meteora-damm-v2") p.flag = "warn";
  else if (p.dex === "pump-fun" || p.dex === "meteora-dbc") p.flag = "curve";
  else if (p.dex === "pumpswap") {
    const info = await readPumpswapPool({ pool: addr });
    await sleep(500);
    p.flag = !info ? "unread" : info.creator === (await poolAuthority(info.token)) ? "migration" : "warn";
  } else p.flag = "none";
}
const pulled = [...pools.values()].filter((p) => p.worstDrop >= 95);
const partial = [...pools.values()].filter((p) => p.worstDrop > 0 && p.worstDrop < 95);
const count = (list, f) => list.filter(f).length;
const byDex = {};
for (const p of pulled) byDex[p.dex + ":" + p.flag] = (byDex[p.dex + ":" + p.flag] || 0) + 1;
console.log(JSON.stringify({
  poolsInLog: pools.size,
  pulledAtOrAbove95: pulled.length, pulledFlagged: count(pulled, flagged), pulledByDexAndFlag: byDex,
  partialDrains: partial.length, partialFlagged: count(partial, flagged),
  allPoolsFlagged: count([...pools.values()], flagged),
}, null, 1));
