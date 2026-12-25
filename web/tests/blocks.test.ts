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
  assert.equal(parseBlocks("- [x] d")[0].done, true);
});
test("numbered list is renumbered after a block is inserted", () => {
  const bs = parseBlocks("1. a\n2. b");
  bs.splice(1, 0, { id: "x", t: "ol", text: "new" });
  assert.equal(serializeBlocks(bs), "1. a\n2. new\n3. b");
});
test("empty notes stay empty", () => {
  assert.equal(rt(""), "");
  assert.equal(serializeBlocks(parseBlocks("\n\n")), "");
});
test("old plain notes are untouched", () => {
  assert.equal(rt("birinchi qator\nikkinchi qator"), "birinchi qator\nikkinchi qator");
});
