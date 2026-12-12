# Exit Window

Seeker Mobile Apps track, Long Tail hackathon.

Demo video (2:22, recorded on a Solana Seeker): https://youtu.be/TPYnSfOb6No

Share any Solana token to Exit Window and get a plain-words verdict in about five seconds, before you buy: can more be minted, can wallets be frozen, how much real money is in the pool, **and whether the person who added the liquidity can pull it out in one transaction**. Watch a token and your phone gets a push alert; tapping it opens the same card, and a Sell button appears if your wallet holds the token.

![Share sheet to verdict](docs/screens/share-sheet.gif)

<img src="docs/screens/1-established.png" width="240"> <img src="docs/screens/2-risky.png" width="240"> <img src="docs/screens/3-withdraw-warning.png" width="240"> <img src="docs/screens/4-alert.png" width="240"> <img src="docs/screens/5-wallet.png" width="240"> <img src="docs/screens/6-widget.png" width="240">

Left to right: an established token, a thin token, a pool whose liquidity can be withdrawn in one transaction (already pulled when we captured it), a test alert opened from a push (a live pool, 3 minutes old, with the withdraw warning), the Wallet tab with alerts on, and the home-screen widget.

## Does it work? Measured on real fresh pools

We watched brand-new Solana pools (pump.fun, PumpSwap, Meteora) log-only in two runs on Dec 8 to 9. The test that matters is the pools that first appeared after the withdraw rule was final (Dec 8 23:59 UTC; the rule was committed 31 minutes into the second run): 21 pools, 15 were pulled (95% or more of liquidity gone), and the rule would have flagged 14 of those 15 before the pull. 15 pools were flagged, and 14 of them were pulled. That is a small sample. The whole second run (70 pools, about 3.8 hours) gives 30 pulled and 26 flagged, but its first 31 minutes were visible when the rule was written. Log 1 (20 of 20) is in-sample. The script applies the rule after the fact to the logged pool data, so "flagged" means "the rule would have flagged it", not a record of what a card showed at the time. Logs are in `data/`, and `npm run score` re-derives every number below (it needs network for a public Solana RPC, no key).

| | Log 1 (data/fresh-watch-1.jsonl) | Log 2 (data/fresh-watch-2.jsonl) | Both |
| --- | --- | --- | --- |
| Window | Dec 8 20:33 to 23:28 UTC (about 3 h) | Dec 8 23:28 to Dec 9 03:16 UTC (about 3.8 h) | |
| Pools in the log | 39 (only pools that alerted) | 70 | |
| Pools that were pulled (95% or more of liquidity gone) | 20 | 30 | 50 |
| ...of those, the rule would have flagged ("can withdraw in one transaction") **before** the pull | 20 (in-sample) | 26 of 30 (87%); **14 of 15 on the 21 pools first seen after the rule was final** | 46 of 50 |
| Liquidity-drop alerts raised | 31 | 40 | |
| ...already 95% or more gone when the alert fired (too late to act) | 20 | 30 | 50 of 71 |
| Partial drains (some liquidity left to sell into) | 11 | 10 | 21 |
| ...of those, lost at least half again within 60 minutes | not measured | 6 of 10 (median 8 min after the alert; 4, 5, 7, 8, 12, 55) | |

**Extended run, same watcher left running to Dec 12 09:20 UTC** (`LOG2=data/fresh-watch-2-to-dec12.jsonl npm run score`): of 931 pools first logged after the rule was final, 396 were pulled (95% or more of the liquidity gone). The rule would have flagged 350 of those 396 before the pull (88%), and 350 of the 391 pools it flagged were pulled (90%). Of the 46 it missed, 18 were pump.fun bonding-curve pools and 23 were PumpSwap migration pools. In the same run the watcher raised 493 liquidity-drop alerts, and 408 of them fired when 95% or more was already gone.

How to read it:
- **The before-you-buy warning is the strong result; the alert is the modest one.** Polling once a minute cannot beat a single-transaction pull (50 of 71 alerts fired after the fact), which is why the card warns before you buy instead.
- The rule was written after seeing log 1 and committed 31 minutes into log 2, so only the 21 log-2 pools first logged after 23:59:38 UTC are a clean test: 14 of 15 pulls flagged (the one miss is a PumpSwap pool that pump.fun graduated). Across all of log 2, the 4 misses are 3 pump.fun launch curves that went to nothing (the line does not cover curves) and that 1 graduated pool.
- Cost of the warning: in log 2, 28 of 70 pools were flagged, 26 were pulled within the window, 1 drained partly, 1 was untouched; in the clean subset, 15 pools were flagged and 14 were pulled. The window is hours, not days, so this says the rule is accurate on fresh pools, not that every flagged pool will be pulled eventually.
- The alert is a small lift only: 4 of the 10 partial-drain alerts were false (the pool stayed calm or grew), and 13 of 30 pools that never alerted also lost half their quote balance in some hour. The sample is 10 partial drains from one night. We have not tuned thresholds on it.
- A real alert on a Seeker: on Dec 11 at 23:22 IST a pool we were watching from a Seeker (Stratum) lost all its quote-side liquidity, and the phone got "Liquidity was pulled" (logged as alert 1 in the Worker's alert_log; shown in the demo video). Delivery latency is not measured beyond that.
- Pools drained before the watcher's first read cannot alert at all: on Dec 12 the JACK pool showed $27,126 of real liquidity and the withdraw warning when we checked it, and was empty about a minute later, before the first watch read.
- Since Dec 12 the watcher also alerts once when almost all of the liquidity seen since watching began is gone, which catches slow drains the 15-minute window misses.
- Not measured: any real sale with funds.

The warning line itself: PumpSwap pools are read on chain and compared with pump.fun's graduation address (wallet-created pool = warning, graduation = note); Meteora DAMM v2 is judged by pool type, since whoever added the liquidity can withdraw it unless they locked it and we cannot see locks; launch curves get a note that no separate liquidity owner exists, which does not say the price is safe; established pools (90 days or older, $250k or more real depth, GT Score 30 or more) are not second-guessed.

## Try it in 5 minutes

1. Install the APK from the latest [release](../../releases) on a Seeker, an Android phone or an emulator (arm64 and x86_64 are both in it). On an emulator also install the Solana Mobile test wallet, [fakewallet-v1-release.apk](https://github.com/solana-mobile/mobile-wallet-adapter/releases/download/v2.2.1/fakewallet-v1-release.apk) (the other three Fake Wallet files on that page are not needed).
2. Open the app and tap the three example chips: an established token, a thin token, and "Withdrawable", which asks our server for a live new pool whose liquidity its creator can withdraw in one transaction (it says so if none is live right now). On a verdict, Back or the Check tab returns to the input, and "Check another token" does the same.
3. Share a token from X, Telegram or Jupiter through the Android share sheet; Exit Window is in the chooser.
4. Wallet tab: connect, "Turn on alerts", approve the sign-in message (nothing is sent, an empty wallet works).
5. Watching tab: tap "Watch a live risky token" (it prefers a pool with the withdraw warning), then "Send test alert", tap the push, and read the verdict with its alert banner.
6. The Fake Wallet's authorize screen says "Verification failed". That is the test wallet, which does not verify any app (our site does publish the app-link file, and Android reports the domain as verified); it is harmless and the sign-in works.
7. A Sell button appears on a card only if your wallet holds that token; "Sell all on Jupiter" then shows a quote and asks you to confirm.

The app talks to our own server only. No CoinGecko key is in the app or in this repo.

## How CoinGecko API is used

All market and token data is the CoinGecko onchain API (Pro), called only from our Cloudflare Worker, which is also the key proxy and exposes only its own verdict and watch routes. One check is not CoinGecko: for a PumpSwap pool, the Worker reads the pool account over Solana RPC (`getAccountInfo`) to see who created it, a pump.fun graduation or an ordinary wallet that can withdraw (`worker/src/lp.js`).

| Endpoint | Used for |
| --- | --- |
| `/onchain/networks/solana/tokens/{mint}/info` | mint and freeze authority, honeypot flag, GT Score, top 10 holder share |
| `/onchain/networks/solana/tokens/{mint}/pools` | pool age, reported reserve, trades in the last hour |
| `/onchain/networks/solana/pools/multi/{pools}` with `include_composition` and `include_volume_breakdown` | verdict: real (quote-token) liquidity in the main pool; watcher: quote-token balance, buy and sell volume, bonding-curve graduation |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | watcher: top-holder outflow |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | the 3 hour price line on the card |
| `/onchain/networks/solana/new_pools` | the "Brand new" example |

Findings that shaped the design: balances and buy/sell volume only come back from `pools/multi` with the include flags; holder data is often empty for tokens under an hour old and honeypot is usually "unknown", so the card says so instead of passing; pump.fun curve pools hold almost no real quote token, so the watcher compares the quote-token balance (not USD) and reports a graduation as a migration, never a rug. Verdict lookups are capped at 9,000 upstream calls a day and the watcher at 6,000, counted in D1, with a short cache and a per-IP limit of 300 uncached lookups a day (cached lookups are free). Every data screen carries "Powered by CoinGecko API" linked to coingecko.com/en/api.

## How Solana Mobile is used

- **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`) for wallet connect, message signing and the Jupiter sell (the wallet approves; the app never holds keys).
- **Sign In With Solana** registers a phone for alerts: single-use expiring nonce, Ed25519 verification on the Worker, no funds needed. On a Seeker the approval runs through Seed Vault (it signs the sign-in message, not a transaction).
- **Seeker Genesis Token** holders see a "Seeker verified" chip and get 50 watches and 30-second checks, read onchain on the server.
- Android share sheet intake, FCM push and a home-screen widget (up to 3 watched tokens, verdict colour and liquidity change, tap a row to open that token); native Android only, no web view.

## Limits, plainly

The home-screen widget redraws when the app opens, when the watch list changes, when an alert arrives or is tapped while the app is running, and on Android's 30-minute widget refresh (the platform minimum). A push that arrives while the app is closed therefore shows on the widget at the next refresh or app open, not instantly; the footer shows when it was last updated. Its data comes from the same cached verdicts and watcher history as the app, so it adds no extra CoinGecko calls beyond the cached verdict lookups.

Live against real mainnet data, but small: no third-party users yet. The Jupiter sell is mainnet only; quote and transaction checks are unit tested, and the full sale has not been run with real funds by us. When several alerts stack into one Android notification group, tapping the group summary only opens the app; tapping an individual alert opens that token's verdict. A wallet holding more than 2000 NFT-shaped Token-2022 tokens gets no Seeker perk decision and is treated as a non-holder after 24 hours.

## Repo layout and running it yourself

- `app/` the Android app (Expo, React Native)
- `worker/` Cloudflare Worker: verdict, SIWS, watcher (cron, every minute), FCM sender. Tests: `cd worker && node --test`
- `web/` static page, privacy page, and the thin proxy and RPC relay on Vercel
- `scripts/` APK build, the log-only fresh-pool watcher, and the scoring scripts; `data/` the two logs

```bash
cp .env.example .env                       # COINGECKO_API_KEY=...
cd worker && cp .dev.vars.example .dev.vars
npx wrangler d1 create exit-window && npx wrangler d1 migrations apply exit-window --remote
npx wrangler secret put CG_API_KEY && npx wrangler secret put SESSION_SECRET && npx wrangler secret put FCM_SERVICE_ACCOUNT
npx wrangler deploy
cd ../app && cp google-services.example.json google-services.json   # add your Firebase config
EXPO_PUBLIC_API_BASE=https://<your-worker>.workers.dev ../scripts/build-apk.sh
```

Tests: `npm run score` (measurements), `cd worker && node --test`, `cd web && node --test`; CI also runs the app tests and gitleaks on every push.
