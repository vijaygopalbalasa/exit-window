import test from "node:test";
import assert from "node:assert/strict";
import { safeEqual } from "../src/safe-equal.js";

test("safeEqual is true only for identical strings", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), false); // an unset secret never matches
  assert.equal(safeEqual("abc", null), false);
  assert.equal(safeEqual(undefined, "abc"), false);
});
