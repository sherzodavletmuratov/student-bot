import test from "node:test";
import assert from "node:assert/strict";
import { parseQuick, shortDate } from "../src/parse.ts";

const now = new Date(2026, 11, 17, 10, 0); // Thu 17 Dec 2026

test("ertaga 18:00 soliq to'lovi", () => {
  const p = parseQuick("ertaga 18:00 soliq to'lovi", now);
  assert.deepEqual(p, { title: "Soliq to'lovi", dueOn: "2026-12-18", dueTime: "18:00", tags: [] });
});
test("bugun only", () => {
  const p = parseQuick("Dorixonaga borish bugun", now);
  assert.equal(p.title, "Dorixonaga borish"); assert.equal(p.dueOn, "2026-12-17"); assert.equal(p.dueTime, null);
});
test("time only means today", () => {
  const p = parseQuick("uchrashuv 9:30", now);
  assert.equal(p.dueOn, "2026-12-17"); assert.equal(p.dueTime, "09:30"); assert.equal(p.title, "Uchrashuv");
});
test("soat 18", () => {
  const p = parseQuick("ertaga soat 18 sport", now);
  assert.equal(p.dueTime, "18:00"); assert.equal(p.title, "Sport"); assert.equal(p.dueOn, "2026-12-18");
});
test("weekday and offsets", () => {
  assert.equal(parseQuick("dushanba kuni hisobot", now).dueOn, "2026-12-21");
  assert.equal(parseQuick("3 kundan keyin xat", now).dueOn, "2026-12-20");
  assert.equal(parseQuick("indinga tort", now).dueOn, "2026-12-19");
});
test("russian words", () => {
  const p = parseQuick("завтра 07:15 зарядка", now);
  assert.equal(p.dueOn, "2026-12-18"); assert.equal(p.dueTime, "07:15"); assert.equal(p.title, "Зарядка");
});
test("plain text has no date", () => {
  const p = parseQuick("kitob o'qish", now);
  assert.deepEqual(p, { title: "Kitob o'qish", dueOn: null, dueTime: null, tags: [] });
});

test("#tags are extracted", () => {
  const p = parseQuick("ertaga hisobot #ish #Universitet", now);
  assert.deepEqual(p.tags, ["ish", "universitet"]); assert.equal(p.title, "Hisobot"); assert.equal(p.dueOn, "2026-12-18");
});

test("shortDate labels", () => {
  assert.equal(shortDate("2026-12-17", null, now), "Bugun");
  assert.equal(shortDate("2026-12-18", "18:00:00", now), "Ertaga 18:00");
  assert.equal(shortDate("2026-12-16", null, now), "Kecha");
  assert.equal(shortDate("2026-12-20", null, now), "Yak");
  assert.equal(shortDate("2026-12-30", null, now), "30 dek");
  assert.equal(shortDate(null, null, now), "");
});
