// Plain-words verdict from CoinGecko token info and pool data. Every line names its source.
// Missing data is "unknown", never a pass.

const RANK = { ok: 0, note: 0, unknown: 1, warn: 2, bad: 3 };
const SRC = "CoinGecko";

export function parseTokenPools(json) {
  const list = json && Array.isArray(json.data) ? json.data : [];
  const n = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  return list
    .map((r) => {
      const a = r.attributes || {};
      const h1 = a.transactions && a.transactions.h1;
      return {
        address: a.address,
        name: a.name || null,
        createdAt: a.pool_created_at || null,
        reserveUsd: n(a.reserve_in_usd),
        tx: { h1: h1 ? { buys: n(h1.buys), sells: n(h1.sells) } : null },
      };
    })
    .filter((p) => p.address && p.reserveUsd !== null)
    .sort((x, y) => y.reserveUsd - x.reserveUsd);
}

const L = (id, level, text) => ({ id, level, text, source: SRC });

function ageText(ms) {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return min + " minutes";
  const h = Math.round(min / 60);
  if (h < 48) return h + " hours";
  return Math.round(h / 24) + " days";
}

const usd = (v) => "$" + Math.round(v).toLocaleString("en-US");

export function buildVerdict({ info, pools, now = Date.now() }) {
  const lines = [];
  const i = info || {};
  let top = pools && pools.length ? pools[0] : null;
  // A token that has traded for months with deep liquidity and a decent CoinGecko score is "established".
  // Stablecoin issuers and staking pools hold mint or freeze authority by design, so that alone is explained, not flagged.
  // The test uses an old pool with real depth, because a brand-new pool can report any reserve figure but cannot fake its age.
  const age = (p) => (p.createdAt && Number.isFinite(Date.parse(p.createdAt)) ? now - Date.parse(p.createdAt) : null);
  const anchor = (pools || []).filter((p) => age(p) !== null && age(p) >= 90 * 86_400_000 && p.reserveUsd >= 250_000).sort((a, b) => age(b) - age(a))[0] || null;
  const established = !!anchor && (i.gtScore === null || i.gtScore === undefined || i.gtScore >= 30);
  if (established) top = anchor;
  const topAge = top ? age(top) : null;
  const estNote = established ? " It has traded for " + ageText(topAge) + " with " + usd(top.reserveUsd) + " of liquidity in its main pool." : "";

  lines.push(
    i.mintAuthority === false ? L("mint", "ok", "Nobody can mint more of this token.")
    : i.mintAuthority === true ? (established ? L("mint", "note", "The issuer can mint more of this token, as stablecoin and staking issuers do by design." + estNote) : L("mint", "bad", "The creator can still mint unlimited new tokens."))
    : L("mint", "unknown", "Could not check whether new tokens can be minted."),
  );
  lines.push(
    i.freezeAuthority === false ? L("freeze", "ok", "Nobody can freeze your tokens.")
    : i.freezeAuthority === true ? (established ? L("freeze", "note", "The issuer can freeze wallets, as regulated stablecoin issuers do by design." + estNote) : L("freeze", "bad", "The creator can freeze wallets holding this token."))
    : L("freeze", "unknown", "Could not check whether wallets can be frozen."),
  );
  lines.push(
    i.honeypot === "yes" ? L("honeypot", "bad", "Flagged as a honeypot: you may not be able to sell.")
    : i.honeypot === "no" ? L("honeypot", "ok", "Not flagged as a honeypot.")
    : L("honeypot", "unknown", "Honeypot check has no result for this token."),
  );
  lines.push(
    i.top10Pct === null || i.top10Pct === undefined ? L("holders", "unknown", "Holder spread is not available yet.")
    : established ? L("holders", i.top10Pct >= 70 ? "warn" : i.top10Pct >= 30 ? "note" : "ok", "The top 10 wallets hold " + i.top10Pct.toFixed(0) + "% of the supply. For a token this established that usually includes pools and treasuries.")
    : i.top10Pct >= 50 ? L("holders", "bad", "The top 10 wallets hold " + i.top10Pct.toFixed(0) + "% of the supply.")
    : i.top10Pct >= 30 ? L("holders", "warn", "The top 10 wallets hold " + i.top10Pct.toFixed(0) + "% of the supply.")
    : L("holders", "ok", "The top 10 wallets hold " + i.top10Pct.toFixed(0) + "% of the supply."),
  );
  if (i.devHoldingPct !== null && i.devHoldingPct !== undefined && i.devHoldingPct >= 20) {
    lines.push(L("dev", "warn", "The creator wallet still holds " + i.devHoldingPct.toFixed(0) + "% of the supply."));
  }

  if (top && top.createdAt && Number.isFinite(Date.parse(top.createdAt))) {
    const ms = now - Date.parse(top.createdAt);
    lines.push(ms < 24 * 3_600_000 ? L("age", "warn", "The main pool is only " + ageText(ms) + " old.") : L("age", "ok", "The main pool is " + ageText(ms) + " old."));
  } else lines.push(L("age", "unknown", "Pool age is not available."));

  lines.push(
    !top ? L("liquidity", "unknown", "No pool with liquidity was found.")
    : top.reserveUsd < 5_000 ? L("liquidity", "bad", "Only " + usd(top.reserveUsd) + " of liquidity: a small sale moves the price a lot.")
    : top.reserveUsd < 50_000 ? L("liquidity", "warn", usd(top.reserveUsd) + " of liquidity in the main pool.")
    : L("liquidity", "ok", usd(top.reserveUsd) + " of liquidity in the main pool."),
  );

  let hb = 0, hs = 0, any = false;
  for (const p of pools || []) {
    const h = p.tx && p.tx.h1;
    if (h && h.buys !== null && h.sells !== null) { hb += h.buys; hs += h.sells; any = true; }
  }
  const h1 = any ? { buys: hb, sells: hs } : null;
  if (h1 && h1.buys + h1.sells >= 30) {
    const share = h1.sells / (h1.buys + h1.sells);
    lines.push(share >= 0.65 ? L("sells", "warn", Math.round(share * 100) + "% of trades in the last hour were sells.") : L("sells", "ok", Math.round(share * 100) + "% of trades in the last hour were sells."));
  } else lines.push(L("sells", "unknown", "Too few trades in the last hour to read."));

  if (i.gtScore !== null && i.gtScore !== undefined) {
    lines.push(i.gtScore < 30 ? L("score", "warn", "CoinGecko's GT Score is low (" + Math.round(i.gtScore) + " of 100).") : L("score", "ok", "CoinGecko's GT Score is " + Math.round(i.gtScore) + " of 100."));
  }

  // "unknown" only sets the headline when most core checks came back empty. An unchecked honeypot flag
  // is common even on large tokens and stays a visible line without changing the headline.
  let level = "ok";
  for (const l of lines) if ((l.level === "warn" || l.level === "bad") && RANK[l.level] > RANK[level]) level = l.level;
  const core = lines.filter((l) => ["mint", "freeze", "holders", "liquidity", "age"].includes(l.id));
  if (level === "ok" && core.filter((l) => l.level === "unknown").length >= 3) level = "unknown";
  const headline = { bad: "High risk", warn: "Be careful", unknown: "Not enough data", ok: "No red flags found" }[level];
  return { level, headline, lines, token: { mint: i.mint || null, name: i.name || null, symbol: i.symbol || null, imageUrl: i.imageUrl || null }, pool: top ? top.address : null };
}
