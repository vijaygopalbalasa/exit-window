import test from "node:test";
import assert from "node:assert/strict";
import { poolAuthority, isOnCurve } from "../src/pda.js";
import { b58decode } from "../src/siws.js";

// Values read from real PumpSwap pools on mainnet and checked against @solana/kit's getProgramDerivedAddress.
test("the pump.fun pool-authority address matches real migrated pools (bumps 250 and 254)", async () => {
  assert.equal(await poolAuthority("4FJV4q91bVKACenUUV8rTdm4fh5WRWd1DyRs9M9FzRS7"), "FoeN5dDVAq8M9Titk9Shgzg3gz65hBAMy4G5ufFR2oro");
  assert.equal(await poolAuthority("bLamehFr4YQzAJWDj13F8cppMtAMDT8piSJhHGvcy6W"), "J23cEtbuspawXz2GCEwWqCxZfL3p3ipvft3nT2ZntgZZ");
});

test("a wallet-created pool's creator is not the pool authority of its mint (bump 255)", async () => {
  assert.equal(await poolAuthority("52Sdx11HrhDCpdWkLqTUMioaWkChi4uqwZfNSEpVBAGS"), "H8Pq61tic9sNZWLYhghveBpEiL2rMESNpqGQUyc64L6X");
  assert.notEqual(await poolAuthority("52Sdx11HrhDCpdWkLqTUMioaWkChi4uqwZfNSEpVBAGS"), "FM1YMuu1oKTjtuaffK3FdMvBd45SFyN6XFW4NoPyxZNK");
});

test("isOnCurve tells wallet keys from program addresses", () => {
  assert.equal(isOnCurve(b58decode("FM1YMuu1oKTjtuaffK3FdMvBd45SFyN6XFW4NoPyxZNK")), true); // a wallet
  assert.equal(isOnCurve(b58decode("FoeN5dDVAq8M9Titk9Shgzg3gz65hBAMy4G5ufFR2oro")), false); // a PDA
});
