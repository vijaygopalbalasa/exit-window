import { createApp } from "./app.js";
import { d1Store } from "./store.js";
import { makeCg } from "./coingecko.js";
import { makeFcm } from "./fcm.js";
import { tick } from "./watcher.js";
import { budgeted } from "./budget.js";
import { makeHandler } from "./handler.js";
import { hasSgt } from "./sgt.js";
import { readPumpswapCreator } from "./lp.js";

// Solana's public RPC refuses Cloudflare's shared addresses, so chain reads go through the Vercel relay (shared secret).
function relay(env) {
  return {
    rpcUrl: env.RPC_RELAY_URL,
    fetchFn: (url, init) => fetch(url, { ...init, headers: { ...(init && init.headers), "x-exit-proxy-secret": env.PROXY_SECRET || "" } }),
  };
}

// 500k calls must last to Dec 22. Verdicts get at most 9,000 upstream calls a day and the watcher 6,000.
const VERDICT_CAP = 9000;
const WATCH_CAP = 6000;

let fcm = null; // module scope: the Google OAuth token is reused across requests and cron ticks

function deps(env) {
  const store = d1Store(env.DB);
  const cg = makeCg({ base: env.CG_BASE || undefined, header: env.CG_HEADER || undefined, key: env.CG_API_KEY });
  const push = {
    async send(token, msg) {
      if (typeof token === "string" && token.startsWith("local:")) return { ok: false, status: 0, error: "no_push_token" };
      if (!env.FCM_SERVICE_ACCOUNT) return { ok: false, status: 0, error: "push_not_configured" };
      fcm = fcm || makeFcm({ serviceAccount: JSON.parse(env.FCM_SERVICE_ACCOUNT) });
      return fcm.send(token, msg);
    },
  };
  return { store, cg, push };
}

// Module scope: one app per isolate, so the verdict, fresh-token and rate-limit caches survive between requests.
// Daily limits and budgets live in D1 and hold across isolates.
const handle = makeHandler((env) => {
  const d = deps(env);
  return createApp({ ...d, cg: budgeted({ cg: d.cg, store: d.store, bucket: "verdict", cap: VERDICT_CAP }), siwsDomain: env.SIWS_DOMAIN, secret: env.SESSION_SECRET, proxySecret: env.PROXY_SECRET || "", sgtCheck: (address) => hasSgt({ address, ...relay(env) }), lpCheck: ({ pool, mint }) => readPumpswapCreator({ pool, mint, ...relay(env) }) });
});

export default {
  async fetch(request, env) {
    return handle(request, env);
  },
  async scheduled(controller, env) {
    const d = deps(env);
    const when = new Date(controller.scheduledTime);
    const summary = await tick({ ...d, cg: budgeted({ cg: d.cg, store: d.store, bucket: "watch", cap: WATCH_CAP, now: () => when.getTime() }), now: when.getTime(), holders: when.getUTCMinutes() % 5 === 0 });
    console.log(JSON.stringify({ tick: when.toISOString(), ...summary }));
    // Seeker holders' pools get a second read half a minute later, so their checks run about every 30 seconds.
    await new Promise((r) => setTimeout(r, 30_000));
    const fast = await tick({ ...d, cg: budgeted({ cg: d.cg, store: d.store, bucket: "watch", cap: WATCH_CAP, now: () => when.getTime() + 30_000 }), now: when.getTime() + 30_000, fastOnly: true });
    if (fast.polled || fast.alerts) console.log(JSON.stringify({ fast: when.toISOString(), ...fast }));
  },
};
