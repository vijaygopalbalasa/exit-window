import test from "node:test";
import assert from "node:assert/strict";
import { verifySiws, b58decode, b58encode, parseSiwsMessage } from "../src/siws.js";

const enc = new TextEncoder();
const NOW = Date.parse("2026-12-09T10:00:30.000Z");

async function wallet() {
  const kp = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  return { kp, pub, address: b58encode(pub) };
}

function message(o) {
  const m = {
    domain: "exitwindow.test",
    address: "ADDR",
    statement: "Sign in to Exit Window",
    uri: "exitwindow://",
    version: "1",
    chainId: "mainnet",
    nonce: "n0nceABC123",
    issuedAt: "2026-12-09T10:00:00.000Z",
    expirationTime: "2026-12-09T10:01:00.000Z",
    notBefore: "2026-12-09T10:00:00.000Z",
    requestId: "req-1",
    resources: ["exitwindow://a", "exitwindow://b"],
    ...o,
  };
  return (
    m.domain + " wants you to sign in with your Solana account:\n" + m.address + "\n\n" + m.statement + "\n\n" +
    "URI: " + m.uri + "\nVersion: " + m.version + "\nChain ID: " + m.chainId + "\nNonce: " + m.nonce +
    "\nIssued At: " + m.issuedAt + "\nExpiration Time: " + m.expirationTime + "\nNot Before: " + m.notBefore +
    "\nRequest ID: " + m.requestId + "\nResources:\n" + m.resources.map((r) => "- " + r).join("\n")
  );
}

async function signed(over = {}) {
  const w = await wallet();
  const text = message({ address: w.address, ...over });
  const msg = enc.encode(text);
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", w.kp.privateKey, msg));
  return { w, text, msg, sig };
}

const okNonce = () => {
  const seen = new Set();
  return async (n) => (n === "n0nceABC123" && !seen.has(n) ? (seen.add(n), true) : false);
};
const base = (extra) => ({ expectedDomain: "exitwindow.test", consumeNonce: okNonce(), now: NOW, ...extra });

test("base58 round trips, including leading zeros", () => {
  const b = new Uint8Array([0, 0, 1, 2, 3, 250]);
  assert.deepEqual(b58decode(b58encode(b)), b);
  assert.equal(b58encode(new Uint8Array(32)).length, 32);
});

test("parseSiwsMessage reads every field", () => {
  const p = parseSiwsMessage(message({ address: "ADDR" }));
  assert.equal(p.domain, "exitwindow.test");
  assert.equal(p.address, "ADDR");
  assert.equal(p.nonce, "n0nceABC123");
  assert.equal(p.expirationTime, "2026-12-09T10:01:00.000Z");
  assert.equal(p.resources.length, 2);
});

test("a valid sign-in verifies and returns the address", async () => {
  const s = await signed();
  const r = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...base() });
  assert.deepEqual(r, { ok: true, address: s.w.address });
});

test("a tampered message fails the signature check", async () => {
  const s = await signed();
  const bad = enc.encode(s.text.replace("Sign in to Exit Window", "Send me your funds"));
  const r = await verifySiws({ address: s.w.address, message: bad, signature: s.sig, ...base() });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "bad_signature");
});

test("a signature from a different key fails", async () => {
  const s = await signed();
  const other = await wallet();
  const r = await verifySiws({ address: other.address, message: s.msg, signature: s.sig, ...base() });
  assert.equal(r.ok, false);
});

test("the address inside the message must match the claimed address", async () => {
  const s = await signed({ address: "SomeoneElse" });
  const r = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...base() });
  assert.equal(r.reason, "address_mismatch");
});

test("wrong domain is rejected", async () => {
  const s = await signed({ domain: "evil.example" });
  const r = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...base() });
  assert.equal(r.reason, "bad_domain");
});

test("expired sign-in is rejected", async () => {
  const s = await signed({ expirationTime: "2026-12-09T10:00:10.000Z" });
  const r = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...base() });
  assert.equal(r.reason, "expired");
});

test("a message from the future is rejected", async () => {
  const s = await signed({ notBefore: "2026-12-09T10:05:00.000Z", issuedAt: "2026-12-09T10:05:00.000Z", expirationTime: "2026-12-09T10:06:00.000Z" });
  const r = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...base() });
  assert.equal(r.reason, "not_yet_valid");
});

test("a message with no expiration is rejected", async () => {
  const s = await signed();
  const text = s.text.replace(/Expiration Time: .*\n/, "");
  const w = s.w;
  const msg = enc.encode(text);
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", w.kp.privateKey, msg));
  const r = await verifySiws({ address: w.address, message: msg, signature: sig, ...base() });
  assert.equal(r.reason, "no_expiry");
});

test("an unknown nonce is rejected", async () => {
  const s = await signed({ nonce: "forgedNonce99" });
  const r = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...base() });
  assert.equal(r.reason, "bad_nonce");
});

test("a nonce can be used once", async () => {
  const s = await signed();
  const opts = base();
  const a = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...opts });
  const b = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...opts });
  assert.equal(a.ok, true);
  assert.equal(b.reason, "bad_nonce");
});

test("a bad signature does not burn the nonce", async () => {
  const s = await signed();
  const opts = base();
  const bad = s.sig.slice(); bad[0] ^= 1;
  const a = await verifySiws({ address: s.w.address, message: s.msg, signature: bad, ...opts });
  const b = await verifySiws({ address: s.w.address, message: s.msg, signature: s.sig, ...opts });
  assert.equal(a.ok, false);
  assert.equal(b.ok, true);
});

test("garbage input never throws", async () => {
  const r = await verifySiws({ address: "not-base58-0OIl", message: new Uint8Array([1, 2]), signature: new Uint8Array(3), ...base() });
  assert.equal(r.ok, false);
});
