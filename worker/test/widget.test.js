import test from "node:test";
import assert from "node:assert/strict";
import { shapeWidget, liquidityChange } from "../src/widget.js";

const T0 = Date.parse("2026-12-09T10:00:00Z");
const snap = (min, bal, mint = "So1") => ({ ts: T0 + min * 60_000, quoteMint: mint, quoteBal: bal });
const w = (mint, label) => ({ mint, pool: "P" + mint, label });
const v = (level, symbol) => ({ level, headline: level, token: { symbol, name: symbol } });

test("liquidity change is last vs first quote balance in the window, null when there is not enough history", () => {
  assert.deepEqual(liquidityChange({ history: [snap(0, 100), snap(10, 60)] }), { pct: -40, windowMin: 10 });
  assert.deepEqual(liquidityChange({ history: [snap(0, 50), snap(14, 75)] }), { pct: 50, windowMin: 14 });
  assert.equal(liquidityChange({ history: [snap(0, 100)] }), null);
  assert.equal(liquidityChange({ history: [snap(0, 100), snap(1, 10)] }), null); // under 2 minutes is noise
  assert.equal(liquidityChange(null), null);
  assert.equal(liquidityChange({ history: [snap(0, 0), snap(10, 5)] }), null); // no divide by zero
  assert.equal(liquidityChange({ history: [snap(0, 100, "A"), snap(10, 5, "B")] }), null); // different quote token, not comparable
});

test("at most 3 items, worst verdict first, then biggest liquidity drop", () => {
  const watches = ["a", "b", "c", "d", "e"].map((m) => w(m));
  const verdicts = new Map([["a", v("ok", "A")], ["b", v("bad", "B")], ["c", v("warn", "C")], ["d", v("bad", "D")], ["e", v("unknown", "E")]]);
  const states = new Map([["Pb", { history: [snap(0, 100), snap(10, 90)] }], ["Pd", { history: [snap(0, 100), snap(10, 20)] }]]);
  const items = shapeWidget({ watches, verdicts, states });
  assert.deepEqual(items.map((i) => i.mint), ["d", "b", "c"]);
  assert.equal(items[0].liqChangePct, -80);
  assert.equal(items[0].level, "bad");
});

test("a token with no verdict yet is unknown, never green; name falls back to label then a short mint", () => {
  const items = shapeWidget({ watches: [w("MINT1234567890", "Label"), w("ZZZZ1111222233334444")], verdicts: new Map(), states: new Map() });
  assert.equal(items[0].level, "unknown");
  assert.equal(items[0].name, "Label");
  assert.equal(items[1].name, "ZZZZ...4444");
  assert.equal(items[1].liqChangePct, null);
});

test("names drop the pool suffix: the token symbol first, else the label before ' / '", () => {
  const items = shapeWidget({ watches: [w("a", "JUP / SOL"), w("b", "Foo / SOL")], verdicts: new Map([["a", v("ok", "JUP")]]), states: new Map() });
  assert.equal(items.find((i) => i.mint === "a").name, "JUP");
  assert.equal(items.find((i) => i.mint === "b").name, "Foo");
});

test("no watches gives an empty list", () => {
  assert.deepEqual(shapeWidget({ watches: [], verdicts: new Map(), states: new Map() }), []);
});

test("v0.5.3: a single-glyph symbol shows as Name (SYM) on the widget, and a bare watch label is not a glyph", () => {
  const w = [{ mint: "Hn8xXfkZEhqeKxkeLK5BjisUWiXFANhKHzWYs7aRpump", pool: "P", label: "Retail" }];
  const v = new Map([[w[0].mint, { level: "bad", headline: "High risk", token: { symbol: "R", name: "Retail" } }]]);
  assert.equal(shapeWidget({ watches: w, verdicts: v, states: new Map() })[0].name, "Retail (R)");
});
