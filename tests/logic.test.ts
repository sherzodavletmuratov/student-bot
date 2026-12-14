import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  buildPlan,
  formatList,
  localDate,
  parseDate,
  parseTime,
  placeIndex,
  startFromChoice,
  startFromTime,
} from "../supabase/functions/_shared/logic.ts";
import type { Task } from "../supabase/functions/_shared/types.ts";

const task = (o: Partial<Task>): Task => ({
  id: "x",
  userId: 1,
  title: "t",
  kind: "oneoff",
  quadrant: 1,
  rank: 1,
  deadline: null,
  firstStep: null,
  firstStepAt: null,
  firstStepSentAt: null,
  skippedOn: null,
  skips: 0,
  planOn: null,
  planPos: null,
  outcome: null,
  exploreAskedOn: null,
  done: false,
  doneAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  ...o,
});

test("localDate uses Tashkent time (UTC+5)", () => {
  // 20:00 UTC on Dec 9 is already 01:00 on Dec 10 in Tashkent
  assert.equal(localDate(new Date("2026-12-09T20:00:00Z")), "2026-12-10");
  assert.equal(localDate(new Date("2026-12-09T18:59:00Z")), "2026-12-09");
});

test("addDays crosses month and year", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("parseTime", () => {
  assert.equal(parseTime("18:30"), "18:30");
  assert.equal(parseTime("7.05"), "07:05");
  assert.equal(parseTime("24:00"), null);
  assert.equal(parseTime("abc"), null);
});

test("parseDate: DD.MM rolls to next year when passed, rejects invalid and past", () => {
  assert.equal(parseDate("25.12", "2026-12-09"), "2026-12-25");
  assert.equal(parseDate("01.03", "2026-12-09"), "2027-03-01");
  assert.equal(parseDate("31.02", "2026-12-09"), null);
  assert.equal(parseDate("01.01.2026", "2026-12-09"), null);
  assert.equal(parseDate("09.12.2026", "2026-12-09"), "2026-12-09");
  assert.equal(parseDate("hello", "2026-12-09"), null);
});

test("startFromChoice: 18:00 today if future, else tomorrow; morning = tomorrow 06:00", () => {
  const morning = new Date("2026-12-09T05:00:00Z"); // 10:00 Tashkent
  assert.equal(startFromChoice("eve", morning)!.toISOString(), "2026-12-09T13:00:00.000Z");
  const night = new Date("2026-12-09T14:00:00Z"); // 19:00 Tashkent
  assert.equal(startFromChoice("eve", night)!.toISOString(), "2026-12-10T13:00:00.000Z");
  assert.equal(startFromChoice("morning", morning)!.toISOString(), "2026-12-09T01:00:00.000Z".replace("09T", "10T"));
  assert.equal(startFromChoice("1h", morning)!.toISOString(), "2026-12-09T06:00:00.000Z");
  assert.equal(startFromChoice("none", morning), null);
});

test("startFromTime moves to tomorrow when the time already passed", () => {
  const now = new Date("2026-12-09T10:00:00Z"); // 15:00 Tashkent
  assert.equal(startFromTime("16:00", now).toISOString(), "2026-12-09T11:00:00.000Z");
  assert.equal(startFromTime("09:00", now).toISOString(), "2026-12-10T04:00:00.000Z");
});

test("placeIndex puts the new task before later/no deadlines, null goes last", () => {
  const ex = [
    task({ id: "a", deadline: "2026-12-10" }),
    task({ id: "b", deadline: "2026-12-20" }),
    task({ id: "c", deadline: null }),
  ];
  assert.equal(placeIndex(ex, "2026-12-05"), 0);
  assert.equal(placeIndex(ex, "2026-12-15"), 1);
  assert.equal(placeIndex(ex, "2026-12-25"), 2);
  assert.equal(placeIndex(ex, null), 3);
  assert.equal(placeIndex([], "2026-12-25"), 0);
});

test("formatList groups by quadrant in 1..4 order and escapes HTML", () => {
  const out = formatList([
    task({ id: "a", title: "last", quadrant: 4 }),
    task({ id: "b", title: "<b>first</b>", quadrant: 1 }),
  ]);
  assert.ok(out.indexOf("1 · ВАЖНЫЕ СРОЧНЫЕ") < out.indexOf("4 · НЕВАЖНЫЕ НЕСРОЧНЫЕ"));
  assert.ok(out.includes("&lt;b&gt;first&lt;/b&gt;"));
});

test("buildPlan: today's scheduled first steps first, then priority, max 3, skips hidden", () => {
  const today = "2026-12-09";
  const open = [
    task({ id: "q1", quadrant: 1, rank: 1 }),
    task({ id: "q2", quadrant: 2, rank: 1 }),
    task({ id: "q3", quadrant: 3, rank: 1 }),
    task({ id: "sched", quadrant: 4, rank: 1, firstStepAt: "2026-12-09T08:00:00Z" }),
    task({ id: "skipped", quadrant: 1, rank: 0, skippedOn: today }),
  ];
  const plan = buildPlan(open, today).map((t) => t.id);
  assert.deepEqual(plan, ["sched", "q1", "q2"]);
});
