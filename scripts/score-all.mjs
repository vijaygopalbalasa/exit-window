// One command that re-derives every measurement in the README from the committed logs (data/fresh-watch-*.jsonl).
// Needs network: PumpSwap pool creators are read from a public Solana RPC. No API key needed.
// Usage: npm run score
import { execFileSync } from "node:child_process";
const run = (script, file) => JSON.parse(execFileSync("node", ["scripts/" + script, file], { encoding: "utf8", maxBuffer: 1e8 }));
// LOG2 swaps in a longer snapshot of the second run, e.g. LOG2=data/fresh-watch-2-to-dec12.jsonl npm run score.
const files = ["data/fresh-watch-1.jsonl", process.env.LOG2 || "data/fresh-watch-2.jsonl"];
const CUTOFF = "2026-12-08T23:59:38Z"; // commit time of the final withdraw-rule change (2f4f5d7)
const v = files.map((f, i) => (i === 1 ? JSON.parse(execFileSync("node", ["scripts/score-vanish.mjs", f, CUTOFF], { encoding: "utf8", maxBuffer: 1e8 })) : run("score-vanish.mjs", f)));
const f2 = run("score-followup.mjs", files[1]);
const t = { pulls: 0, flagged: 0 };
for (const x of v) { t.pulls += x.pulledAtOrAbove95; t.flagged += x.pulledFlagged; }
console.log("Before-you-buy line (would the rule have flagged the pool before it was pulled? The rule is applied after the fact to the logged pool data, not read from a card shown at the time)");
v.forEach((x, i) => console.log("  " + files[i] + ": " + x.pulledFlagged + " of " + x.pulledAtOrAbove95 + " pulls (95%+ gone) flagged; pools flagged in the log: " + x.allPoolsFlagged + " of " + x.poolsInLog + (i === 0 ? " (log 1 only holds pools that alerted)" : "")));
const sb = v[1].subset;
console.log("  clean subset, log 2 pools first logged after " + sb.cutoff + " (the rule was final): " + sb.poolsFirstSeenAfter + " pools, " + sb.pulled + " pulled, " + sb.pulledFlagged + " of " + sb.pulled + " flagged; pools flagged " + sb.flaggedPools + ", of which pulled " + sb.flaggedAndPulled + "; missed: " + (sb.missed.join(", ") || "none"));
console.log("  both logs: " + t.flagged + " of " + t.pulls + " flagged");
console.log("Liquidity-drop alerts, " + files[1] + " (observed until " + f2.observedUntil + ")");
console.log("  alerts " + f2.alerts + "; already 95%+ gone at alert " + f2.pulled95 + "; partial drains " + f2.partial + " (scorable at +60 min " + f2.partialScorable60 + ")");
console.log("  partial drains that lost half again within 60 min: " + f2.partialHit + "; stayed calm: " + f2.partialFalse + "; median minutes to that loss: " + f2.medianLeadMin);
console.log("  baseline, never-alerted pools watched 60+ min that lost half their quote balance in some hour: " + f2.baseline.lostHalfIn60min + " of " + f2.baseline.poolsObservedAtLeast60min);
