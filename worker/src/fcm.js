// FCM HTTP v1 sender for a Worker: service-account JWT (RS256 via WebCrypto) -> OAuth token -> messages:send.

const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));

function pemToDer(pem) {
  const body = pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

export async function signJwt(sa, nowSec) {
  const head = enc({ alg: "RS256", typ: "JWT" });
  const claims = enc({ iss: sa.client_email, scope: SCOPE, aud: sa.token_uri, iat: nowSec, exp: nowSec + 3600 });
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claims)));
  return head + "." + claims + "." + b64u(sig);
}

export function makeFcm({ serviceAccount, fetchFn = fetch, nowFn = Date.now }) {
  let cached = null;

  async function accessToken() {
    const nowSec = Math.floor(nowFn() / 1000);
    if (cached && cached.exp - 60 > nowSec) return cached.token;
    const jwt = await signJwt(serviceAccount, nowSec);
    const r = await fetchFn(serviceAccount.token_uri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + jwt,
    });
    if (!r.ok) throw new Error("fcm oauth " + r.status);
    const j = await r.json();
    cached = { token: j.access_token, exp: nowSec + (j.expires_in || 3600) };
    return cached.token;
  }

  return {
    async send(deviceToken, { title, body, data = {} }) {
      const token = await accessToken();
      const message = {
        token: deviceToken,
        notification: { title, body },
        data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
        // The tag is per token and alert kind: a new alert for the same token replaces the old one, different tokens stay separate.
        android: { priority: "HIGH", notification: { channel_id: "alerts", ...(data.mint ? { tag: String(data.mint) + ":" + String(data.kind || "alert") } : {}) } },
      };
      const r = await fetchFn("https://fcm.googleapis.com/v1/projects/" + serviceAccount.project_id + "/messages:send", {
        method: "POST",
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (r.ok) return { ok: true };
      let j = null;
      try { j = await r.json(); } catch {}
      const txt = JSON.stringify(j || {});
      const unregistered = r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT.*token/i.test(txt) && r.status === 400;
      return unregistered ? { ok: false, unregistered: true, status: r.status } : { ok: false, status: r.status };
    },
  };
}
