# Exit Window

Share any Solana token to Exit Window and get a plain verdict in about five seconds. If you hold the token, your phone warns you on leading signals while you can still get out.

Native Android app for Solana Mobile Seeker (Expo / React Native). Built for the Long Tail hackathon, Seeker Mobile Apps track. Data by Coingecko API.

## At a glance

**Outcome:** share a Solana token to Exit Window and get a plain-words verdict in about five seconds; watch it, and a push alert opens the same card with a sell option.

**Headline number:** the "can the liquidity vanish in one transaction" line would have flagged **24 of 27** real single-transaction pulls we recorded before they happened. Limits: two small logs of fresh pools from one night, 3 of the 27 were launch-curve pulls the line does not cover, and 5 of 9 warned pools in the second log were not pulled in a short window. It says "common on fresh pools", not "precise". Details below.

**Alerts, honestly:** of 40 liquidity-drop alerts, 30 fired when the pool was already 95% or more gone (no warning possible). Of the 10 partial drains, 6 lost at least half again within 60 minutes (median 8 minutes), 4 did not. Only a small lift over the base rate on fresh pools; see "Does it warn in time?".

### 5-minute judge path

1. Install the APK from the latest release on a Seeker, Android phone or emulator. On an emulator also install the Solana Mobile Fake Wallet.
2. Open the app. Tap the three example chips: established token (no red flags, with context), thin token (High risk), newest token on CoinGecko.
3. Tap "Watch a live risky token", or share any token from X, Telegram or Jupiter through the share sheet.
4. Wallet tab: connect, "Turn on alerts", approve sign-in. Watching tab: "Send test alert", tap the push, see the verdict with the alert banner.
5. Optional: with a wallet holding the token, "Sell all on Jupiter" shows a quote and asks you to confirm.

![Share sheet to verdict](docs/screens/share-sheet.gif)

<img src="docs/screens/1-established.png" width="240"> <img src="docs/screens/2-risky.png" width="240"> <img src="docs/screens/3-withdraw-warning.png" width="240"> <img src="docs/screens/4-alert.png" width="240">

Left to right: an established token, a thin token, a pool whose liquidity can be withdrawn in one transaction (already pulled when we captured it), and a test alert opened from a push.

## What it does

1. **Check a token.** Share a token from X, Telegram, Phantom or Jupiter to Exit Window through the Android share sheet, or paste an address. A card answers in plain words: can more be minted, can wallets be frozen, honeypot flag, how much the top 10 wallets hold, how old the main pool is, how much liquidity it has, the share of sells in the last hour, and CoinGecko's GT Score. Anything CoinGecko cannot tell us says "no result" instead of passing.
2. **Watch it.** Connect any wallet (an empty one works) with Mobile Wallet Adapter and sign in with Solana. Watch any token. A watcher polls about once a minute and sends a push alert on liquidity leaving a pool, big holders selling, or a sell-pressure spike. These are early warnings, not instant ones.
3. **Try it without waiting for a rug.** The first screen has three examples (an established token, a thin one, and the newest token CoinGecko lists right now). On the Watching tab, "Send test alert" delivers a push in your own session in the same format as a real one, and tapping it opens that token's verdict. "Watch a live risky token" starts watching a brand-new pool in one tap.

Established tokens are judged in context: a stablecoin issuer that can freeze wallets by design is explained, not flagged red. A token with almost no liquidity and a young pool is flagged red.

## Install and try it (about 2 minutes)

1. Download the APK (`exit-window-v*.apk`) from the latest [release](../../releases) and install it on a Seeker, an Android phone, or an emulator (arm64 and x86_64 are both in the APK).
2. On an emulator, install a wallet that supports Mobile Wallet Adapter. The Solana Mobile **Fake Wallet** from the [mobile-wallet-adapter repo](https://github.com/solana-mobile/mobile-wallet-adapter) works.
3. Open Exit Window, tap an example or paste a token address, read the card.
4. Open the Wallet tab, connect, then "Turn on alerts" and approve the sign-in in the wallet. Open the Watching tab and tap "Send test alert".

The app talks to our own server only. No CoinGecko key is in the app or in this repo.

## How Coingecko API is used

All data comes from the CoinGecko onchain API (Pro, Analyst key), called only from our Cloudflare Worker, which is also the key proxy. The app never sees the key and the Worker exposes only its own verdict and watch routes, not a pass-through.

| Endpoint | Used for |
| --- | --- |
| `/onchain/networks/solana/tokens/{mint}/info` | mint and freeze authority, honeypot flag, GT Score, top 10 holder share, creator holding |
| `/onchain/networks/solana/tokens/{mint}/pools` | pool age, liquidity, trades in the last hour across all pools |
| `/onchain/networks/solana/pools/multi/{pools}` with `include_composition` and `include_volume_breakdown` | watcher: quote-token balance, buy and sell volume, bonding-curve graduation |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | watcher: top-holder outflow |
| `/onchain/networks/solana/new_pools` | the "Brand new" example |

Findings from real data that shaped the design:
- Balances and buy/sell volume only come back from `pools/multi` with the include flags above.
- Holder data is often empty for tokens minted in the last hour and honeypot is usually "unknown"; the card shows that instead of a number.
- pump.fun bonding-curve pools hold almost no real quote token, and a graduation moves liquidity to a new pool. The watcher compares the quote-token balance (not USD), re-points on graduation and reports a migration, never a rug.
- Call budget: verdict lookups are capped at 9,000 upstream calls a day and the watcher at 6,000, counted in D1, with a short cache and a per-IP rate limit, so the key lasts through judging.

## How Solana Mobile is used

- **Mobile Wallet Adapter** (via `@wallet-ui/react-native-kit`) for wallet connect and message signing.
- **Sign In With Solana** to register a phone for alerts. The Worker issues a single-use, expiring nonce, the wallet signs a SIWS message, and the Worker verifies the Ed25519 signature before it stores the device. No funds or transactions are needed.
- Scaffolded from the official `solana-mobile` Expo template. Native Android only, no web view shell.

## Status, plainly

Working: share-sheet and paste intake, verdict card, MWA connect, SIWS registration, watch list, push delivery (FCM), test alert, three example tokens, server watcher with liquidity, holder and sell-pressure signals. Also built: when a wallet is connected and holds the token you are looking at (for example after tapping an alert), "Sell all on Jupiter" gets a quote for SOL, shows it, and only after you confirm hands the swap to your wallet to approve through Mobile Wallet Adapter. It is mainnet only. The quote and transaction checks are unit tested; the full sale has not been executed with real funds by us. The wallet card shows a "Seeker verified" chip when the wallet holds the Seeker Genesis Token (read onchain through the official `@solana-mobile/skr-genesis-token` package). Exit Window never holds keys or moves funds on its own.

Known limits: when several alerts stack into one Android notification group, tapping the group's summary only opens the app (on the Watching tab it was last on); tapping an individual alert opens that token's verdict. Android makes that summary, and the app is not told when it is tapped. Seeker Genesis holders get 50 watches and 30-second checks, read on the server; a wallet holding more than 2000 NFT-shaped Token-2022 tokens gets no perk decision and is treated as a non-holder after 24 hours.

## Does it warn in time? Measured, not claimed

We ran the watcher log-only over about 70 brand-new Solana pools (pump.fun, PumpSwap, Meteora) for about 3 hours on Dec 8 to 9 (`scripts/fresh-watch.mjs`, `scripts/score-old.mjs`). It raised 31 liquidity-drop alerts on distinct pools, plus a few sell-pressure and migration alerts. Checked afterwards against the pool's own balances:

- **20 of 31 (65%) fired when 95% or more of the pool's liquidity was already gone.** These are single-transaction pulls on PumpSwap and Meteora DAMM v2. A once-a-minute poll cannot beat them, so they are not exit warnings. The alert now says "Liquidity was pulled ... selling may not be possible" instead of pretending to be early.
- **11 of 31 (35%) were partial drains (31% to 94% down at alert time) where some liquidity was left to sell into.** In 7 of those 11 the pool then lost at least half of what remained. In 4 it stayed flat. None came back up.
- No alert we reviewed was a false positive in the sense of liquidity returning, but this is 31 samples from one afternoon and several are dust-sized pools, so it is not a precision claim. We have not yet measured price at +30 and +60 minutes for these (the older log did not record it).
- Lead time: not measurable on this first set. See the second log below.

### Second log (Dec 8 to 9, 2 hours of follow-up per alerted pool)

A second run (`logs/fresh-watch-2.jsonl`, scored by `scripts/score-followup.mjs`) watched about 70 fresh pools for about 2.5 hours and recorded the alerted pools every minute for 2 hours afterwards. Observed until 02:00 UTC on Dec 9.

- 40 distinct pools raised a liquidity-drop alert. **30 of 40 (75%) were already 95% or more gone** when it fired. No lead time is possible there.
- **10 of 40 were partial drains. 6 of those 10 then lost at least half of what was left (liquidity or price) within 60 minutes. 4 of 10 stayed flat or rose, so 4 of 10 were false positives.** Median time from alert to that second loss: 8 minutes (4, 5, 7, 8, 12 and 55). Three of the four false positives were launch curves (pump.fun and Meteora DBC) already down 64% to 91% at alert time that then stayed calm; the fourth was a PumpSwap pool that grew.
- Baseline: of 30 pools that never alerted and were watched for at least 60 minutes, 13 lost half their quote-side balance in some 60-minute window. Fresh pools are volatile, so a 6-in-10 hit rate is only a small lift over that baseline.
- n is 10 for the partial drains, from one night, many of them tiny pools. This is a rough rate, not a precision claim. We have not tuned the thresholds on it, because tuning on 10 samples would fit noise.

What this means for the pitch: the useful alerts are gradual drains and sell-pressure spikes; an instant liquidity pull cannot be warned about by polling, which is why the verdict card also checks authorities, holder concentration and real liquidity before you buy.

### The before-you-buy line for single-transaction pulls

Because most pulls cannot be beaten by polling, the verdict card now carries a line, "who can withdraw the liquidity", for the pool types we can say something true about:

- **PumpSwap:** we read the pool account on Solana (public RPC) and compare its creator with pump.fun's own graduation address for that token. A pool made by pump.fun's graduation is shown as a note. A pool made by a regular wallet is a warning: unless that wallet burned or locked the liquidity (we cannot see that), it can take all of it out in one transaction.
- **Meteora DAMM v2:** judged by pool type only. Whoever added the liquidity can withdraw it in one transaction unless they locked it, and we cannot see locks, so the line says that.
- **Launch curves (pump.fun, Meteora DBC):** a note that no separate liquidity owner exists. It does not say the price is safe.
- Pools of any other type get no line, and an established pool (90 days or older, $250k or more of real depth, a GT Score of 30 or more) is not second-guessed.

How it scores on the pools we recorded (`scripts/score-vanish.mjs`, rules applied to the logs, PumpSwap creators read on chain):

- First log: all 20 of the 20 single-transaction pulls (12 Meteora DAMM v2, 8 PumpSwap) would have carried the warning before the pull. All 8 PumpSwap pulls were wallet-created pools. The 2 PumpSwap pools that only drained partway (36% and 42%) were pump.fun graduations and would have got the note, not the warning.
- Second log (45 pools watched for about 25 minutes, a different set of pools): 7 lost 95% or more. 4 would have been flagged (3 PumpSwap, 1 DAMM v2). The other 3 were pump.fun launch curves that went to nothing, which this line does not cover. Across both logs, 24 of 27 pulls would have been flagged.
- The cost: in the second log 9 pools got the warning and 4 of them were pulled within that window, so 5 were not (yet). That is a short window on a small set, so it says the warning is common on fresh pools and not a precision figure. The first log only recorded pools that alerted, so it has no such count.

- `app/` the Android app
- `worker/` Cloudflare Worker: verdict, SIWS, watcher (cron, every minute), FCM sender. Tests: `cd worker && node --test`
- `scripts/` APK build and a log-only fresh-pool watcher used to find real alerts

## Run it yourself

```bash
cp .env.example .env                       # COINGECKO_API_KEY=...
cd worker && cp .dev.vars.example .dev.vars
npx wrangler d1 create exit-window && npx wrangler d1 migrations apply exit-window --remote
npx wrangler secret put CG_API_KEY && npx wrangler secret put SESSION_SECRET && npx wrangler secret put FCM_SERVICE_ACCOUNT
npx wrangler deploy
cd ../app && cp google-services.example.json google-services.json   # add your Firebase config
EXPO_PUBLIC_API_BASE=https://<your-worker>.workers.dev ../scripts/build-apk.sh
```

Tests: `cd worker && node --test` (labelled real-data verdict set, signal rules, SIWS, push, budget). CI runs the tests and gitleaks on every push.
