import test from "node:test";
import assert from "node:assert/strict";
import { makeHandler } from "../src/handler.js";
import { createApp } from "../src/app.js";
import { fx, memStore } from "./helpers.js";

test("the app is built once per isolate, not once per request", async () => {
  let builds = 0;
  const handle = makeHandler(() => { builds++; return async () => new Response("ok"); });
  const env = {};
  await handle(new Request("https://w.test/v1/health"), env);
  await handle(new Request("https://w.test/v1/health"), env);
  assert.equal(builds, 1);
});

test("two requests through the handler share the fresh-token cache", async () => {
  let cgCalls = 0;
  const cg = { async get(p) { if (p.includes("/new_pools")) { cgCalls++; return { ok: true, status: 200, json: fx("new_pools.live-keyless.json") }; } return { ok: false, status: 404, json: null }; } };
  const handle = makeHandler(() => createApp({ store: memStore(), cg, push: {}, siwsDomain: "x.test", secret: "s".repeat(32) }));
  const a = await handle(new Request("https://w.test/v1/fresh"), {});
  const b = await handle(new Request("https://w.test/v1/fresh"), {});
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(cgCalls, 1);
});
