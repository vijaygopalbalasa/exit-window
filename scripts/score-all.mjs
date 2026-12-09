// One command that re-derives every measurement in the README from the committed logs (data/fresh-watch-*.jsonl).
// Needs network: PumpSwap pool creators are read from a public Solana RPC. No API key needed.
// Usage: npm run score
import { execFileSync } from "node:child_process";
const run = (script, file) => JSON.parse(execFileSync("node", ["scripts/" + script, file], { encoding: "utf8", maxBuffer: 1e8 }));
const files = ["data/fresh-watch-1.jsonl", "data/fresh-watch-2.jsonl"];
const v = files.map((f) => run("score-vanish.mjs", f));
const f2 = run("score-followup.mjs", files[1]);
const t = { pulls: 0, flagged: 0 };
for (const x of v) { t.pulls += x.pulledAtOrAbove95; t.flagged += x.pulledFlagged; }
console.log("Before-you-buy line (would the pool have carried the withdraw warning before it was pulled?)");
v.forEach((x, i) => console.log("  " + files[i] + ": " + x.pulledFlagged + " of " + x.pulledAtOrAbove95 + " pulls (95%+ gone) flagged; pools flagged in the log: " + x.allPoolsFlagged + " of " + x.poolsInLog + (i === 0 ? " (log 1 only holds pools that alerted)" : "")));
console.log("  both logs: " + t.flagged + " of " + t.pulls + " flagged");
console.log("Liquidity-drop alerts, " + files[1] + " (observed until " + f2.observedUntil + ")");
console.log("  alerts " + f2.alerts + "; already 95%+ gone at alert " + f2.pulled95 + "; partial drains " + f2.partial + " (scorable at +60 min " + f2.partialScorable60 + ")");
console.log("  partial drains that lost half again within 60 min: " + f2.partialHit + "; stayed calm: " + f2.partialFalse + "; median minutes to that loss: " + f2.medianLeadMin);
console.log("  baseline, never-alerted pools watched 60+ min that lost half their quote balance in some hour: " + f2.baseline.lostHalfIn60min + " of " + f2.baseline.poolsObservedAtLeast60min);
