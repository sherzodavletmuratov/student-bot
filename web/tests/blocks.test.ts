import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBlocks, serializeBlocks } from "../src/blocktext.ts";

const rt = (s: string) => serializeBlocks(parseBlocks(s));

test("round trip keeps every block type", () => {
  const src = "# Reja\nmatn\n- olma\n- anor\n1. bir\n2. ikki\n- [ ] sut\n- [x] non";
  assert.equal(rt(src), src);
});
test("types are detected", () => {
  const t = parseBlocks("# h\n- u\n1. o\n- [x] d\np").map((b) => b.t);
  assert.deepEqual(t, ["h", "ul", "ol", "todo", "p"]);
  assert.equal(parseBlocks("> t")[0].t, "tg");
  assert.equal(parseBlocks("- [x] d")[0].done, true);
});
test("numbered list is renumbered after a block is inserted", () => {
  const bs = parseBlocks("1. a\n2. b");
  bs.splice(1, 0, { id: "x", t: "ol", text: "new", lvl: 0 });
  assert.equal(serializeBlocks(bs), "1. a\n2. new\n3. b");
});
test("empty notes stay empty", () => {
  assert.equal(rt(""), "");
  assert.equal(serializeBlocks(parseBlocks("\n\n")), "");
});
test("old plain notes are untouched", () => {
  assert.equal(rt("birinchi qator\nikkinchi qator"), "birinchi qator\nikkinchi qator");
});
test("toggle with nested children round trips", () => {
  const src = "> Reja\n  ichida\n  - band\n    - ichki band\nkeyin";
  assert.equal(rt(src), src);
  const bs = parseBlocks(src);
  assert.deepEqual(bs.map((b) => b.lvl), [0, 1, 1, 2, 0]);
});
test("numbering is per indent level", () => {
  const src = "1. a\n  1. x\n  2. y\n2. b";
  assert.equal(rt(src), src);
});

import { moveBlock, type Flat } from "../src/blocktext.ts";
const F = (s: string): Flat[] => s.split(" ").map((x) => ({ id: x.replace(/[>+]/g, ""), lvl: (x.match(/\+/g) ?? []).length, tg: x.includes(">") }));
const order = (r: ReturnType<typeof moveBlock>) => r?.ids.join(",");

test("dropping after an open toggle puts the block inside it", () => {
  const r = moveBlock(F(">a b c"), "c", "a", true, new Set());
  assert.equal(order(r), "a,c,b");
  assert.deepEqual(r?.lvls, { c: 1 });
});
test("dropping after a closed toggle goes behind its hidden children and stays outside", () => {
  const r = moveBlock(F(">a +x +y b"), "b", "a", true, new Set(["a"]));
  assert.equal(r, null); // already there, nothing changes
  const r2 = moveBlock(F("z >a +x"), "z", "a", true, new Set(["a"]));
  assert.equal(order(r2), "a,x,z");
  assert.deepEqual(r2?.lvls, {});
});
test("a toggle moves together with its children", () => {
  const r = moveBlock(F(">a +x +y b c"), "a", "c", true, new Set());
  assert.equal(order(r), "b,c,a,x,y");
  assert.equal(r?.lvls && Object.keys(r.lvls).length, 0);
});
test("moving a toggle inside another toggle shifts its children too", () => {
  const r = moveBlock(F(">a >b +x"), "b", "a", true, new Set());
  assert.equal(order(r), "a,b,x");
  assert.deepEqual(r?.lvls, { b: 1, x: 2 });
});
test("dropping onto its own child does nothing; dropping before a child adopts its level", () => {
  assert.equal(moveBlock(F(">a +x"), "a", "x", true, new Set()), null);
  const r = moveBlock(F(">a +x b"), "b", "x", false, new Set());
  assert.equal(order(r), "a,b,x");
  assert.deepEqual(r?.lvls, { b: 1 });
});
test("levels never exceed the maximum", () => {
  const r = moveBlock(F("a +b ++c >d x"), "x", "d", true, new Set());
  assert.ok((r?.lvls.x ?? 0) <= 3);
});
