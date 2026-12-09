import test from "node:test";
import assert from "node:assert/strict";
import { displayName, shortMint } from "../src/label.js";

const M = "Hn8xXfkZEhqeKxkeLK5BjisUWiXFANhKHzWYs7aRpump";

test("a normal symbol is shown as it is", () => {
  assert.equal(displayName({ symbol: "JUP", name: "Jupiter", mint: M }), "JUP");
  assert.equal(displayName({ symbol: "WIF", name: null, mint: M }), "WIF");
});

test("a single-glyph or non-alphanumeric symbol shows Name (SYM), else the short mint", () => {
  assert.equal(displayName({ symbol: "(R)", name: "Retail", mint: M }), "Retail ((R))");
  assert.equal(displayName({ symbol: "R", name: "Retail", mint: M }), "Retail (R)");
  assert.equal(displayName({ symbol: "\u{1F438}", name: "Frog", mint: M }), "Frog (\u{1F438})");
  assert.equal(displayName({ symbol: "(R)", name: null, mint: M }), shortMint(M));
  assert.equal(displayName({ symbol: null, name: null, mint: M }), shortMint(M));
  assert.equal(displayName({ symbol: "$", name: "!!!", mint: M }), shortMint(M));
});

test("a missing symbol falls back to the name, then the short mint", () => {
  assert.equal(displayName({ symbol: null, name: "Retail Token", mint: M }), "Retail Token");
  assert.equal(shortMint(M), "Hn8x...mpump".replace("mpump", "pump").slice(0, 4) + "..." + M.slice(-4));
});
