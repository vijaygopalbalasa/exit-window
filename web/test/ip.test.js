const test = require("node:test");
const assert = require("node:assert/strict");
const { clientIpFrom, forwardHeaders } = require("../api/_ip.js");

test("the client IP is Vercel's x-real-ip, never a header the caller controls", () => {
  const h = { "x-real-ip": "203.0.113.9", "x-forwarded-for": "6.6.6.6, 203.0.113.9", "x-vercel-forwarded-for": "7.7.7.7", "x-client-ip": "8.8.8.8" };
  assert.equal(clientIpFrom(h), "203.0.113.9");
});

test("with no valid x-real-ip the IP is empty, so the Worker falls back to its own view", () => {
  assert.equal(clientIpFrom({ "x-forwarded-for": "6.6.6.6" }), "");
  assert.equal(clientIpFrom({ "x-real-ip": "not-an-ip" }), "");
  assert.equal(clientIpFrom({ "x-real-ip": "1.2.3.4, 5.6.7.8" }), "");
  assert.equal(clientIpFrom({ "x-real-ip": "999.1.1.1" }), "");
  assert.equal(clientIpFrom({}), "");
});

test("IPv6 is accepted", () => {
  assert.equal(clientIpFrom({ "x-real-ip": "2001:db8::1" }), "2001:db8::1");
});

test("forwarded headers carry our secret and the derived IP, and drop every incoming client-ip header", () => {
  const out = forwardHeaders({ "x-real-ip": "203.0.113.9", "x-client-ip": "8.8.8.8", "x-exit-proxy-secret": "attacker", "x-forwarded-for": "6.6.6.6", authorization: "Bearer t", "content-type": "application/json" }, "real-secret");
  assert.equal(out["x-exit-proxy-secret"], "real-secret");
  assert.equal(out["x-client-ip"], "203.0.113.9");
  assert.equal(out.authorization, "Bearer t");
  assert.equal(out["x-forwarded-for"], undefined);
  assert.equal(out["x-vercel-forwarded-for"], undefined);
});

test("no IP means no x-client-ip header at all", () => {
  assert.equal("x-client-ip" in forwardHeaders({ "x-client-ip": "8.8.8.8" }, "s"), false);
});
