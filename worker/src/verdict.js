// Plain-words verdict from CoinGecko token info and pool data. Every line names its source.
// Missing data is "unknown", never a pass.

const RANK = { ok: 0, note: 0, unknown: 1, warn: 2, bad: 3 };

// Issuers whose mint or freeze authority is normal. This is a fixed list of mint addresses, never a rule that
// token data (pool age, liquidity, scores) can satisfy, because an attacker can shape all of that.
const ISSUERS = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { mint: "Circle, the issuer, can mint more USDC by design.", freeze: "Circle can freeze USDC by design." },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { mint: "Tether, the issuer, can mint more USDT by design.", freeze: "Tether can freeze USDT by design." },
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": { mint: "Paxos, the issuer, can mint more PYUSD by design.", freeze: "Paxos can freeze PYUSD by design." },
  HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr: { mint: "Circle, the issuer, can mint more EURC by design.", freeze: "Circle can freeze EURC by design." },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { mint: "Marinade's staking program mints new mSOL when people stake, by design.", freeze: "Marinade can freeze mSOL by design." },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { mint: "Jito's staking program mints new JitoSOL when people stake, by design.", freeze: "Jito can freeze JitoSOL by design." },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: { mint: "BlazeStake's staking program mints new bSOL when people stake, by design.", freeze: "BlazeStake can freeze bSOL by design." },
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm": { mint: "Sanctum's program mints new INF when people deposit, by design.", freeze: "Sanctum can freeze INF by design." },
};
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
        dex: (r.relationships && r.relationships.dex && r.relationships.dex.data && r.relationships.dex.data.id) || null,
        reserveUsd: n(a.reserve_in_usd),
        priceUsd: n(a.base_token_price_usd),
        // CoinGecko reports an exact 0 when a pool has no price movement data for the hour; that is "unknown", not "+0.0%".
        change1h: (() => { const c = n(a.price_change_percentage && a.price_change_percentage.h1); return c === 0 ? null : c; })(),
        quoteLiqUsd: null, // filled from pools/multi composition; null means not confirmed
        tx: { h1: h1 ? { buys: n(h1.buys), sells: n(h1.sells) } : null },
      };
    })
    .filter((p) => p.address && p.reserveUsd !== null)
    .sort((x, y) => y.reserveUsd - x.reserveUsd);
}

const L = (id, level, text) => ({ id, level, text, source: SRC });

function ageText(ms) {
  const unit = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return unit(min, "minute");
  const h = Math.round(min / 60);
  if (h < 48) return unit(h, "hour");
  return unit(Math.round(h / 24), "day");
}

const usd = (v) => "$" + Math.round(v).toLocaleString("en-US");

// The pool the verdict and the watcher both follow: deepest by real quote-side liquidity. Falls back to the biggest
// USD reserve only when no pool's quote side could be measured.
export function mainPool(pools) {
  const list = pools || [];
  const measured = list.filter((p) => Number.isFinite(p.quoteLiqUsd)).sort((a, b) => b.quoteLiqUsd - a.quoteLiqUsd);
  return measured[0] || list[0] || null;
}

const CURVES = new Set(["pump-fun", "meteora-dbc"]);

export function buildVerdict({ info, pools, lp, now = Date.now() }) {
  const lines = [];
  const i = info || {};
  const list = pools || [];
  const age = (p) => (p.createdAt && Number.isFinite(Date.parse(p.createdAt)) ? now - Date.parse(p.createdAt) : null);
  // Real depth is the quote-token side of a pool, doubled. The headline USD reserve counts the token's own
  // price, which a few tiny trades can inflate, so it is never used for a pass.
  const depth = (p) => (Number.isFinite(p.quoteLiqUsd) ? 2 * p.quoteLiqUsd : null);
  const measured = list.filter((p) => depth(p) !== null).sort((a, b) => depth(b) - depth(a));
  const gtOk = Number.isFinite(i.gtScore);
  const oldDeep = measured.filter((p) => age(p) !== null && age(p) >= 90 * 86_400_000 && depth(p) >= 250_000).sort((a, b) => age(b) - age(a))[0] || null;
  const established = !!oldDeep && gtOk && i.gtScore >= 30;
  const top = established ? oldDeep : measured[0] || list[0] || null;
  const topAge = top ? age(top) : null;
  const topDepth = top ? depth(top) : null;
  const young = topAge === null || topAge < 30 * 86_400_000;
  const issuer = i.mint && Object.prototype.hasOwnProperty.call(ISSUERS, i.mint) ? ISSUERS[i.mint] : null;
  const thin = topDepth === null || topDepth < 50_000;

  lines.push(
    i.mintAuthority === false ? L("mint", "ok", "Nobody can mint more of this token.")
    : i.mintAuthority === true ? (issuer ? L("mint", "note", issuer.mint) : young || thin ? L("mint", "bad", "The creator can still mint unlimited new tokens.") : L("mint", "warn", "The creator can still mint more of this token."))
    : L("mint", "unknown", "Could not check whether new tokens can be minted."),
  );
  lines.push(
    i.freezeAuthority === false ? L("freeze", "ok", "Nobody can freeze your tokens.")
    : i.freezeAuthority === true ? (issuer ? L("freeze", "note", issuer.freeze) : young || thin ? L("freeze", "bad", "The creator can freeze wallets holding this token.") : L("freeze", "warn", "The creator can still freeze wallets holding this token."))
    : L("freeze", "unknown", "Could not check whether wallets can be frozen."),
  );
  lines.push(
    i.honeypot === "yes" ? L("honeypot", "bad", "Flagged as a honeypot: you may not be able to sell.")
    : i.honeypot === "no" ? L("honeypot", "ok", "Not flagged as a honeypot.")
    : L("honeypot", "unknown", "Honeypot check has no result for this token."),
  );
  const t10 = i.top10Pct;
  const t10txt = Number.isFinite(t10) ? "The top 10 wallets hold " + t10.toFixed(0) + "% of the supply." : "";
  lines.push(
    !Number.isFinite(t10) ? L("holders", "unknown", "Holder spread is not available yet.")
    : t10 >= 90 ? L("holders", "bad", t10txt)
    : established ? L("holders", t10 >= 70 ? "warn" : t10 >= 30 ? "note" : "ok", t10 >= 30 ? t10txt + " For a token this established that usually includes pools and treasuries." : t10txt)
    : t10 >= 50 ? L("holders", "bad", t10txt)
    : t10 >= 30 ? L("holders", "warn", t10txt)
    : L("holders", "ok", t10txt),
  );
  if (i.devHoldingPct !== null && i.devHoldingPct !== undefined && i.devHoldingPct >= 20) {
    lines.push(L("dev", "warn", "The creator wallet still holds " + i.devHoldingPct.toFixed(0) + "% of the supply."));
  }

  if (topAge !== null) {
    // A pool under 30 days old has no track record, so it never gets a green tick.
    lines.push(topAge < 30 * 86_400_000 ? L("age", "warn", "The main pool is only " + ageText(topAge) + " old.") : L("age", "ok", "The main pool is " + ageText(topAge) + " old."));
  } else lines.push(L("age", "unknown", "Pool age is not available."));

  lines.push(
    !top ? L("liquidity", "unknown", "No pool with liquidity was found.")
    : topDepth === null ? L("liquidity", "unknown", "Could not confirm how much real liquidity the main pool has.")
    : topDepth < 100 && CURVES.has(top.dex) ? L("liquidity", "bad", "Almost no real money is in the pool yet, so the price jumps on every trade.")
    : topDepth < 1 ? L("liquidity", "bad", "Under $1 of real liquidity: a small sale moves the price a lot.")
    : topDepth < 5_000 ? L("liquidity", "bad", "Only " + usd(topDepth) + " of real liquidity: a small sale moves the price a lot.")
    : topDepth < 50_000 ? L("liquidity", "warn", usd(topDepth) + " of real liquidity in the main pool.")
    : L("liquidity", "ok", usd(topDepth) + " of real liquidity in the main pool."),
  );

  let hb = 0, hs = 0, any = false;
  for (const p of list) {
    const h = p.tx && p.tx.h1;
    if (h && h.buys !== null && h.sells !== null) { hb += h.buys; hs += h.sells; any = true; }
  }
  // A dead pool (almost no real liquidity, or the price down 90% or more) never gets a green tick for sells or
  // GT Score: those numbers describe a market that no longer exists.
  const dead = (topDepth !== null && topDepth < 100) || (top && Number.isFinite(top.change1h) && top.change1h <= -90);
  if (dead) {
    // sells and score lines are left out on purpose
  } else if (any && hb + hs >= 30) {
    const share = hs / (hb + hs);
    // Above 55% sells is amber, below 45% is green, in between is neutral (a plain note, not a tick).
    const pct = Math.round(share * 100);
    lines.push(L("sells", share > 0.55 ? "warn" : share < 0.45 ? "ok" : "note", pct + "% of trades in the last hour were sells."));
  } else lines.push(L("sells", "unknown", "Too few trades in the last hour to read."));

  if (gtOk && !dead) {
    lines.push(i.gtScore < 30 ? L("score", "warn", "CoinGecko's GT Score is low (" + Math.round(i.gtScore) + " of 100).") : L("score", "ok", "CoinGecko's GT Score is " + Math.round(i.gtScore) + " of 100."));
  }

  // Can the liquidity vanish in one transaction? Only said where the pool type or the chain tells us. Established
  // pools are not second-guessed, and pool types we have not checked get no line.
  if (top && top.dex && !established) {
    if (CURVES.has(top.dex) && list.every((p) => CURVES.has(p.dex))) {
      lines.push(L("withdraw", "note", "This token is still on its launch curve, so there is no separate liquidity owner who can pull the pool out. The price can still fall hard."));
    } else if (top.dex === "pumpswap") {
      if (lp === "wallet") lines.push({ id: "withdraw", level: "warn", text: "This pool was created by a regular wallet. Unless that wallet burned or locked the liquidity (we cannot see that), it can take all of it out in one transaction.", source: "Solana RPC" });
      else if (lp === "migration") lines.push({ id: "withdraw", level: "note", text: "This pool was created by pump.fun's own graduation, not by a wallet (read on Solana).", source: "Solana RPC" });
      else lines.push({ id: "withdraw", level: "unknown", text: "Could not read who created this pool.", source: "Solana RPC" });
    } else if (top.dex === "meteora-damm-v2") {
      lines.push(L("withdraw", "warn", "In this pool type, whoever added the liquidity can withdraw it in one transaction unless they locked it. We cannot see locks."));
    }
  }

  // "unknown" only sets the headline when most core checks came back empty. An unchecked honeypot flag
  // is common even on large tokens and stays a visible line without changing the headline.
  let level = "ok";
  for (const l of lines) if ((l.level === "warn" || l.level === "bad") && RANK[l.level] > RANK[level]) level = l.level;
  const core = lines.filter((l) => ["mint", "freeze", "holders", "liquidity", "age"].includes(l.id));
  if (level === "ok" && core.filter((l) => l.level === "unknown").length >= 3) level = "unknown";
  const headline = { bad: "High risk", warn: "Be careful", unknown: "Not enough data", ok: "No red flags found" }[level];
  const LABEL = { mint: "mint authority", freeze: "freeze authority", honeypot: "honeypot check", holders: "holder spread", age: "pool age", liquidity: "liquidity", sells: "recent trades", score: "GT Score", dev: "creator holding", withdraw: "who can withdraw the liquidity" };
  const unknown = lines.filter((l) => l.level === "unknown");
  const shown = unknown.length ? [...lines.filter((l) => l.level !== "unknown"), L("unknown", "unknown", "No data yet for: " + unknown.map((l) => LABEL[l.id] || l.id).join(", ") + ".")] : lines;
  const market = top ? { priceUsd: Number.isFinite(top.priceUsd) ? top.priceUsd : null, change1h: Number.isFinite(top.change1h) && !(top.createdAt && now - Date.parse(top.createdAt) < 3_600_000) ? top.change1h : null, change1hRaw: Number.isFinite(top.change1h) ? top.change1h : null, spark: null } : null;
  return { level, headline, lines: shown, checks: lines, market, token: { mint: i.mint || null, name: i.name || null, symbol: i.symbol || null, imageUrl: i.imageUrl || null }, pool: top ? top.address : null };
}
