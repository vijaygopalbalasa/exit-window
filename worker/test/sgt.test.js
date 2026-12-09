import test from "node:test";
import assert from "node:assert/strict";
import { b58decode } from "../src/siws.js";
import { SGT_GROUP, TOKEN_2022, decodeSgtMint, hasSgt } from "../src/sgt.js";

const grp = b58decode(SGT_GROUP);

function mintData({ group = grp, pointer = grp, member = 7n, withMember = true, type = 1 } = {}) {
  const parts = [];
  const header = new Uint8Array(166); header[165] = type; parts.push(header);
  const ext = (t, len, fill) => { const b = new Uint8Array(4 + len); new DataView(b.buffer).setUint16(0, t, true); new DataView(b.buffer).setUint16(2, len, true); fill(b.subarray(4)); return b; };
  parts.push(ext(18, 64, (d) => { d.set(pointer, 32); }));
  if (withMember) parts.push(ext(23, 72, (d) => { d.set(group, 32); new DataView(d.buffer, d.byteOffset).setBigUint64(64, member, true); }));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const b64 = (u8) => btoa(String.fromCharCode(...u8));

test("a Token-2022 mint in the Seeker Genesis group decodes with its member number", () => {
  assert.equal(decodeSgtMint(mintData({ member: 4242n })).memberNumber, 4242n);
});

test("look-alikes are not Seeker Genesis Tokens", () => {
  const other = new Uint8Array(32).fill(7);
  assert.equal(decodeSgtMint(mintData({ group: other })), null);
  assert.equal(decodeSgtMint(mintData({ pointer: other })), null);
  assert.equal(decodeSgtMint(mintData({ withMember: false })), null);
  assert.equal(decodeSgtMint(mintData({ type: 2 })), null);
  assert.equal(decodeSgtMint(new Uint8Array(40)), null);
});

function rpc({ held, mints, fungible = new Set() }) {
  const calls = [];
  const fetchFn = async (url, init) => {
    const body = JSON.parse(init.body); calls.push(body.method);
    if (body.method === "getTokenAccountsByOwner") return { ok: true, json: async () => ({ result: { value: held.map((m) => ({ pubkey: "acct" + m, account: { data: { parsed: { info: { mint: m, tokenAmount: fungible.has(m) ? { amount: "5000000", decimals: 6 } : { amount: "1", decimals: 0 } } } } } })) } }) };
    if (body.method === "getMultipleAccounts") return { ok: true, json: async () => ({ result: { value: body.params[0].map((m) => (mints[m] ? { owner: TOKEN_2022, data: [b64(mints[m]), "base64"] } : null)) } }) };
    return { ok: false, json: async () => ({}) };
  };
  return { fetchFn, calls };
}
const ADDR = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

test("a wallet holding an SGT is a Seeker holder", async () => {
  const { fetchFn } = rpc({ held: ["M1", "M2"], mints: { M2: mintData() } });
  assert.equal(await hasSgt({ address: ADDR, fetchFn }), true);
});

test("a wallet with other Token-2022 tokens only is not, and a wallet with none costs one call", async () => {
  const a = rpc({ held: ["M1"], mints: { M1: mintData({ group: new Uint8Array(32).fill(1) }) } });
  assert.equal(await hasSgt({ address: ADDR, fetchFn: a.fetchFn }), false);
  const b = rpc({ held: [], mints: {} });
  assert.equal(await hasSgt({ address: ADDR, fetchFn: b.fetchFn }), false);
  assert.deepEqual(b.calls, ["getTokenAccountsByOwner"]);
});

test("an RPC failure reports unknown (null), never a false answer", async () => {
  assert.equal(await hasSgt({ address: ADDR, fetchFn: async () => { throw new Error("net"); } }), null);
  assert.equal(await hasSgt({ address: ADDR, fetchFn: async () => ({ ok: false, json: async () => ({}) }) }), null);
});

test("an SGT last among 300 Token-2022 accounts is found (read in batches of 100)", async () => {
  const held = Array.from({ length: 300 }, (_, i) => "M" + i);
  const r = rpc({ held, mints: { M299: mintData() } });
  assert.equal(await hasSgt({ address: ADDR, fetchFn: r.fetchFn }), true);
  assert.equal(r.calls.filter((c) => c === "getMultipleAccounts").length, 3);
});

test("over the 500-mint cap the answer is a fresh false, even if an SGT sits past the cap", async () => {
  const held = Array.from({ length: 600 }, (_, i) => "M" + i);
  const r = rpc({ held, mints: { M599: mintData() } });
  assert.equal(await hasSgt({ address: ADDR, fetchFn: r.fetchFn }), false);
  assert.ok(r.calls.filter((c) => c === "getMultipleAccounts").length <= 5);
});

test("zero-balance accounts are not counted toward the cap", async () => {
  const held = Array.from({ length: 700 }, (_, i) => "M" + i);
  const f = async (url, init) => {
    const b = JSON.parse(init.body);
    if (b.method === "getTokenAccountsByOwner") return { ok: true, json: async () => ({ result: { value: held.map((m, k) => ({ pubkey: "a" + m, account: { data: { parsed: { info: { mint: m, tokenAmount: { amount: k === 699 ? "1" : "0", decimals: 0 } } } } } })) } }) };
    return { ok: true, json: async () => ({ result: { value: b.params[0].map((m) => (m === "M699" ? { owner: TOKEN_2022, data: [b64(mintData()), "base64"] } : null)) } }) };
  };
  assert.equal(await hasSgt({ address: ADDR, fetchFn: f }), true);
});

test("an RPC failure anywhere is null, so the caller keeps its cached value", async () => {
  const held = Array.from({ length: 150 }, (_, i) => "M" + i);
  let n = 0;
  const f = async (url, init) => {
    const b = JSON.parse(init.body);
    if (b.method === "getTokenAccountsByOwner") return rpc({ held, mints: {} }).fetchFn(url, init);
    if (++n === 2) throw new Error("net");
    return { ok: true, json: async () => ({ result: { value: b.params[0].map(() => null) } }) };
  };
  assert.equal(await hasSgt({ address: ADDR, fetchFn: f }), null);
});

test("fungible Token-2022 balances are not candidates, so they do not count toward the 500 cap", async () => {
  const held = Array.from({ length: 900 }, (_, i) => "M" + i);
  const fungible = new Set(held.slice(0, 899));
  const r = rpc({ held, fungible, mints: { M899: mintData() } });
  assert.equal(await hasSgt({ address: ADDR, fetchFn: r.fetchFn }), true);
});
