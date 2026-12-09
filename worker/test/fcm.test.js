import test from "node:test";
import assert from "node:assert/strict";
import { makeFcm, signJwt } from "../src/fcm.js";

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function rsaPem() {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
  const pem = "-----BEGIN PRIVATE KEY-----\n" + btoa(String.fromCharCode(...der)).match(/.{1,64}/g).join("\n") + "\n-----END PRIVATE KEY-----\n";
  return { kp, pem };
}

test("signJwt makes a verifiable RS256 token with the right claims", async () => {
  const { kp, pem } = await rsaPem();
  const jwt = await signJwt({ client_email: "svc@proj.iam.gserviceaccount.com", private_key: pem, token_uri: "https://oauth2.googleapis.com/token" }, 1_000);
  const [h, c, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(b64u(h))), { alg: "RS256", typ: "JWT" });
  const claims = JSON.parse(new TextDecoder().decode(b64u(c)));
  assert.equal(claims.iss, "svc@proj.iam.gserviceaccount.com");
  assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
  assert.equal(claims.iat, 1_000);
  assert.equal(claims.exp, 1_000 + 3600);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", kp.publicKey, b64u(s), new TextEncoder().encode(h + "." + c));
  assert.ok(ok);
});

function fakeFetch(handlers) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const h = handlers.find((x) => url.startsWith(x.prefix));
    return h.reply(url, init);
  };
  f.calls = calls;
  return f;
}
const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

async function setup(sendReply) {
  const { pem } = await rsaPem();
  const sa = { client_email: "svc@p.iam.gserviceaccount.com", private_key: pem, token_uri: "https://oauth2.googleapis.com/token", project_id: "exit-window-test" };
  let n = 0;
  const fetchFn = fakeFetch([
    { prefix: "https://oauth2.googleapis.com/token", reply: () => res(200, { access_token: "ya29.token" + ++n, expires_in: 3600 }) },
    { prefix: "https://fcm.googleapis.com/", reply: sendReply },
  ]);
  return { fcm: makeFcm({ serviceAccount: sa, fetchFn, nowFn: () => 5_000_000 }), fetchFn };
}

test("send posts a high-priority notification plus string data to FCM v1", async () => {
  const { fcm, fetchFn } = await setup(() => res(200, { name: "projects/x/messages/1" }));
  const r = await fcm.send("devtoken", { title: "T", body: "B", data: { kind: "liquidity_drop", n: 5 } });
  assert.equal(r.ok, true);
  const call = fetchFn.calls.find((c) => c.url.includes("fcm.googleapis.com"));
  assert.equal(call.url, "https://fcm.googleapis.com/v1/projects/exit-window-test/messages:send");
  assert.equal(call.init.headers.authorization, "Bearer ya29.token1");
  const m = JSON.parse(call.init.body).message;
  assert.equal(m.token, "devtoken");
  assert.deepEqual(m.notification, { title: "T", body: "B" });
  assert.equal(m.data.n, "5");
  assert.equal(m.android.priority, "HIGH");
});

test("the OAuth token is cached between sends", async () => {
  const { fcm, fetchFn } = await setup(() => res(200, {}));
  await fcm.send("a", { title: "t", body: "b" });
  await fcm.send("b", { title: "t", body: "b" });
  assert.equal(fetchFn.calls.filter((c) => c.url.startsWith("https://oauth2")).length, 1);
});

test("UNREGISTERED and invalid tokens are reported as unregistered", async () => {
  const { fcm } = await setup(() => res(404, { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }));
  assert.deepEqual(await fcm.send("gone", { title: "t", body: "b" }), { ok: false, unregistered: true, status: 404 });
});

test("other FCM failures are not treated as unregistered", async () => {
  const { fcm } = await setup(() => res(503, { error: { status: "UNAVAILABLE" } }));
  const r = await fcm.send("x", { title: "t", body: "b" });
  assert.equal(r.ok, false);
  assert.ok(!r.unregistered);
});

test("each alert gets its own notification tag (token and kind), so alerts for different tokens never replace each other", async () => {
  const sent = async (data) => {
    const { fcm, fetchFn } = await setup(() => res(200, {}));
    await fcm.send("d", { title: "T", body: "B", data });
    return JSON.parse(fetchFn.calls.find((c) => c.url.includes("fcm.googleapis.com")).init.body).message.android.notification;
  };
  assert.equal((await sent({ mint: "MintA", kind: "liquidity_drop" })).tag, "MintA:liquidity_drop");
  assert.notEqual((await sent({ mint: "MintB", kind: "liquidity_drop" })).tag, (await sent({ mint: "MintA", kind: "liquidity_drop" })).tag);
  assert.equal((await sent({ kind: "x" })).tag, undefined);
});
