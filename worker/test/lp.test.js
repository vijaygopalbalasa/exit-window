import test from "node:test";
import assert from "node:assert/strict";
import { readPumpswapCreator } from "../src/lp.js";
import { b58decode } from "../src/siws.js";

function account({ creator, base = "So11111111111111111111111111111111111111112", quote }) {
  const b = new Uint8Array(301);
  b.set(b58decode(creator), 11); b.set(b58decode(base), 43); b.set(b58decode(quote), 75);
  return btoa(String.fromCharCode(...b));
}
const MINT = "4FJV4q91bVKACenUUV8rTdm4fh5WRWd1DyRs9M9FzRS7";
const POOL = "oHTZDnKa35w48DvmY2CJyNJHUujsY165u2ytN1CFAVC";
const rpcWith = (data, owner = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA") => async () => ({ ok: true, json: async () => ({ result: { value: data ? { owner, data: [data, "base64"] } : null } }) });

test("a pool created by pump.fun's graduation is reported as migrated", async () => {
  const r = await readPumpswapCreator({ pool: POOL, mint: MINT, fetchFn: rpcWith(account({ creator: "FoeN5dDVAq8M9Titk9Shgzg3gz65hBAMy4G5ufFR2oro", quote: MINT })) });
  assert.equal(r, "migration");
});

test("a pool created by an ordinary wallet is reported as wallet", async () => {
  const r = await readPumpswapCreator({ pool: POOL, mint: MINT, fetchFn: rpcWith(account({ creator: "FM1YMuu1oKTjtuaffK3FdMvBd45SFyN6XFW4NoPyxZNK", quote: MINT })) });
  assert.equal(r, "wallet");
});

test("anything unreadable is null: wrong owner, missing account, a different token, RPC error", async () => {
  const good = account({ creator: "FM1YMuu1oKTjtuaffK3FdMvBd45SFyN6XFW4NoPyxZNK", quote: MINT });
  assert.equal(await readPumpswapCreator({ pool: POOL, mint: MINT, fetchFn: rpcWith(good, "11111111111111111111111111111111") }), null);
  assert.equal(await readPumpswapCreator({ pool: POOL, mint: MINT, fetchFn: rpcWith(null) }), null);
  assert.equal(await readPumpswapCreator({ pool: POOL, mint: "bLamehFr4YQzAJWDj13F8cppMtAMDT8piSJhHGvcy6W", fetchFn: rpcWith(good) }), null);
  assert.equal(await readPumpswapCreator({ pool: POOL, mint: MINT, fetchFn: async () => { throw new Error("net"); } }), null);
});
