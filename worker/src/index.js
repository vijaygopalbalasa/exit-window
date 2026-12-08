import { createApp } from "./app.js";
import { d1Store } from "./store.js";
import { makeCg } from "./coingecko.js";
import { makeFcm } from "./fcm.js";
import { tick } from "./watcher.js";
import { budgeted } from "./budget.js";

// 500k calls must last to Dec 22. Verdicts get at most 9,000 upstream calls a day and the watcher 6,000.
const VERDICT_CAP = 9000;
const WATCH_CAP = 6000;

function deps(env) {
  const store = d1Store(env.DB);
  const cg = makeCg({ base: env.CG_BASE || undefined, header: env.CG_HEADER || undefined, key: env.CG_API_KEY });
  let fcm = null;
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

export default {
  async fetch(request, env) {
    const d = deps(env);
    return createApp({ ...d, cg: budgeted({ cg: d.cg, store: d.store, bucket: "verdict", cap: VERDICT_CAP }), siwsDomain: env.SIWS_DOMAIN, secret: env.SESSION_SECRET })(request);
  },
  async scheduled(controller, env) {
    const d = deps(env);
    const when = new Date(controller.scheduledTime);
    const summary = await tick({ ...d, cg: budgeted({ cg: d.cg, store: d.store, bucket: "watch", cap: WATCH_CAP, now: () => when.getTime() }), now: when.getTime(), holders: when.getUTCMinutes() % 5 === 0 });
    console.log(JSON.stringify({ tick: when.toISOString(), ...summary }));
  },
};
