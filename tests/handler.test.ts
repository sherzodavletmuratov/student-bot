import { test } from "node:test";
import assert from "node:assert/strict";
import { handleUpdate } from "../supabase/functions/_shared/handler.ts";
import { runTick } from "../supabase/functions/_shared/tick.ts";
import { makeDeps, press, text, USER } from "./helpers.ts";

// 2026-12-09 10:00 Tashkent
const NOW = new Date("2026-12-09T05:00:00Z");

test("one-off flow: title -> kind -> quadrant -> deadline -> start time -> saved", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("Hisob uyga vazifasi"), deps);
  assert.match(tg.last.text, /Bu qanday vazifa/);
  await handleUpdate(press("k:oneoff"), deps);
  await handleUpdate(press("q:1"), deps);
  await handleUpdate(press("d:tomorrow"), deps);
  await handleUpdate(press("s:eve"), deps);

  assert.equal(store.tasks.length, 1);
  const t = store.tasks[0];
  assert.equal(t.title, "Hisob uyga vazifasi");
  assert.equal(t.kind, "oneoff");
  assert.equal(t.quadrant, 1);
  assert.equal(t.deadline, "2026-12-10");
  assert.equal(t.firstStepAt, "2026-12-09T13:00:00.000Z"); // 18:00 Tashkent
  assert.equal(store.sessions.size, 0);
  assert.match(tg.last.text, /Botga yuklandi/);
  assert.match(tg.last.text, /18:00/);
});

test("goal flow asks for first step text; '-' skips it", async () => {
  const { deps, store } = makeDeps(NOW);
  await handleUpdate(text("Diplom"), deps);
  await handleUpdate(press("k:goal"), deps);
  await handleUpdate(press("q:3"), deps);
  await handleUpdate(text("Professorga 3 qatorli xat"), deps);
  assert.equal(store.tasks[0].firstStep, "Professorga 3 qatorli xat");

  await handleUpdate(text("Til o'rganish"), deps);
  await handleUpdate(press("k:goal"), deps);
  await handleUpdate(press("q:3"), deps);
  await handleUpdate(text("-"), deps);
  assert.equal(store.tasks[1].firstStep, null);
});

test("habit and learn are saved right after the quadrant", async () => {
  const { deps, store } = makeDeps(NOW);
  await handleUpdate(text("Ingliz tili"), deps);
  await handleUpdate(press("k:learn"), deps);
  await handleUpdate(press("q:3"), deps);
  assert.equal(store.tasks.length, 1);
  assert.equal(store.tasks[0].kind, "learn");
});

test("custom deadline and custom start time with validation", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("Hisobot"), deps);
  await handleUpdate(press("k:oneoff"), deps);
  await handleUpdate(press("q:2"), deps);
  await handleUpdate(press("d:custom"), deps);
  await handleUpdate(text("noto'g'ri"), deps);
  assert.match(tg.last.text, /Sana tushunarsiz/);
  await handleUpdate(text("25.12"), deps);
  await handleUpdate(press("s:custom"), deps);
  await handleUpdate(text("99:99"), deps);
  assert.match(tg.last.text, /Vaqt tushunarsiz/);
  await handleUpdate(text("11:30"), deps);
  assert.equal(store.tasks[0].deadline, "2026-12-25");
  assert.equal(store.tasks[0].firstStepAt, "2026-12-09T06:30:00.000Z"); // 11:30 Tashkent today
});

test("tasks inside a quadrant are ordered by deadline on insert", async () => {
  const { deps, store } = makeDeps(NOW);
  const add = async (title: string, d: string) => {
    await handleUpdate(text(title), deps);
    await handleUpdate(press("k:oneoff"), deps);
    await handleUpdate(press("q:1"), deps);
    await handleUpdate(press(d), deps);
    await handleUpdate(press("s:none"), deps);
  };
  await add("late", "d:week");
  await add("soon", "d:today");
  await add("mid", "d:tomorrow");
  const order = (await store.listOpen(USER)).map((t) => t.title);
  assert.deepEqual(order, ["soon", "mid", "late"]);
});

test("move up/down swaps within the quadrant only", async () => {
  const { deps, store } = makeDeps(NOW);
  for (const title of ["A", "B"]) {
    await handleUpdate(text(title), deps);
    await handleUpdate(press("k:habit"), deps);
    await handleUpdate(press("q:1"), deps);
  }
  const [a, b] = await store.listOpen(USER);
  assert.deepEqual([a.title, b.title], ["A", "B"]);
  await handleUpdate(press(`dw:${a.id}`), deps);
  assert.deepEqual((await store.listOpen(USER)).map((t) => t.title), ["B", "A"]);
  await handleUpdate(press(`up:${a.id}`), deps);
  assert.deepEqual((await store.listOpen(USER)).map((t) => t.title), ["A", "B"]);
  // moving the first one up is a no-op
  await handleUpdate(press(`up:${a.id}`), deps);
  assert.deepEqual((await store.listOpen(USER)).map((t) => t.title), ["A", "B"]);
});

test("done, delete needs confirmation", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("X"), deps);
  await handleUpdate(press("k:habit"), deps);
  await handleUpdate(press("q:4"), deps);
  const id = store.tasks[0].id;

  await handleUpdate(press(`rm:${id}`), deps);
  assert.match(tg.last.text, /O'chirilsinmi/);
  assert.equal(store.tasks.length, 1);
  await handleUpdate(press(`rmy:${id}`), deps);
  assert.equal(store.tasks.length, 0);

  await handleUpdate(text("Y"), deps);
  await handleUpdate(press("k:habit"), deps);
  await handleUpdate(press("q:4"), deps);
  await handleUpdate(press(`dn:${store.tasks[0].id}`), deps);
  assert.equal(store.tasks[0].done, true);
  assert.equal((await store.listOpen(USER)).length, 0);
});

test("a stale wizard button is rejected without changing anything", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(press("q:1"), deps);
  assert.equal(store.tasks.length, 0);
  assert.match(String(tg.answers[0]), /eskirgan/);
});

test("other users are ignored completely", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("hack", 999), deps);
  await handleUpdate(press("k:goal", 999), deps);
  assert.equal(tg.sent.length, 0);
  assert.equal(store.sessions.size, 0);
});

test("overlong title is refused", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("x".repeat(201)), deps);
  assert.match(tg.last.text, /Juda uzun/);
  assert.equal(store.sessions.size, 0);
});

test("tick: morning plan once per local day, only from 06:00", async () => {
  const { deps, store, tg, clock } = makeDeps(new Date("2026-12-08T23:30:00Z")); // 04:30 Tashkent
  await store.createTask({ userId: USER, title: "T1", kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });

  assert.equal((await runTick(deps)).planSent, false);

  clock.now = new Date("2026-12-09T01:00:00Z"); // 06:00 Tashkent
  assert.equal((await runTick(deps)).planSent, true);
  assert.match(tg.last.text, /Bugungi reja/);
  assert.match(tg.last.text, /T1/);

  clock.now = new Date("2026-12-09T01:01:00Z");
  assert.equal((await runTick(deps)).planSent, false); // not twice

  clock.now = new Date("2026-12-10T05:00:00Z"); // next day, late catch-up still works
  assert.equal((await runTick(deps)).planSent, true);
});

test("tick: first-5-minutes reminder fires once when due", async () => {
  const { deps, store, tg, clock } = makeDeps(new Date("2026-12-09T05:00:00Z"));
  await store.setPlanSentOn(USER, "2026-12-09");
  await store.createTask({ userId: USER, title: "Hisob", kind: "oneoff", quadrant: 1, deadline: null, firstStep: null, firstStepAt: "2026-12-09T13:00:00.000Z" });

  assert.equal((await runTick(deps)).remindersSent, 0);
  clock.now = new Date("2026-12-09T13:00:00Z");
  assert.equal((await runTick(deps)).remindersSent, 1);
  assert.match(tg.last.text, /Hisob/);
  assert.match(tg.last.text, /5 daqiqa/);
  assert.equal((await runTick(deps)).remindersSent, 0);
});

test("plan: skip removes the task from today's plan; done stays visible and shows progress", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (const t of ["P1", "P2"]) {
    await store.createTask({ userId: USER, title: t, kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  }
  const [p1, p2] = await store.listOpen(USER);
  await handleUpdate(text("/today"), deps);
  assert.match(tg.last.text, /0\/2/);
  await handleUpdate(press(`sk:${p1.id}:p`), deps);
  assert.ok(!tg.last.text.includes("P1"));
  assert.ok(tg.last.text.includes("P2"));
  await handleUpdate(press(`dn:${p2.id}:p`), deps);
  assert.match(tg.last.text, /1\/1/);
  assert.match(tg.last.text, /<s>P2<\/s>/); // stays visible, crossed out
  assert.match(tg.last.text, /Bugungi reja tugadi/);
  assert.match(JSON.stringify(tg.last.kb), /Yana bittasini olaman/);
});

test("plan stays fixed all day: finishing a task does not pull a new one in", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (const t of ["A", "B", "C", "D"]) {
    await store.createTask({ userId: USER, title: t, kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  }
  await handleUpdate(text("/today"), deps);
  const [a] = await store.listPlan(USER, "2026-12-09");
  await handleUpdate(press(`dn:${a.id}:p`), deps);
  assert.match(tg.last.text, /1\/3/);
  assert.ok(!tg.last.text.includes("D"));
});

test("plan: reorder with arrows, add a task by hand", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (const t of ["A", "B", "C", "D"]) {
    await store.createTask({ userId: USER, title: t, kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  }
  await handleUpdate(text("/today"), deps);
  const titles = async () => (await store.listPlan(USER, "2026-12-09")).map((t) => t.title).join("");
  assert.equal(await titles(), "ABC");
  const plan = await store.listPlan(USER, "2026-12-09");

  await handleUpdate(press(`pu:${plan[0].id}`), deps);
  assert.match(tg.answers.at(-1) ?? "", /boshida/);
  await handleUpdate(press(`pd:${plan[0].id}`), deps);
  assert.equal(await titles(), "BAC");
  await handleUpdate(press(`pu:${plan[2].id}`), deps);
  assert.equal(await titles(), "BCA");

  await handleUpdate(press("pa"), deps);
  assert.match(JSON.stringify(tg.last.kb), /pi:/);
  const d = (await store.listOpen(USER)).find((t) => t.title === "D")!;
  await handleUpdate(press(`pi:${d.id}`), deps);
  assert.equal(await titles(), "BCAD");
  await handleUpdate(press(`pi:${d.id}`), deps);
  assert.match(tg.answers.at(-1) ?? "", /allaqachon/);
});

test("Bajarilganlar: today's list and the 7-day count", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("🏆 Bajarilganlar"), deps);
  assert.match(tg.last.text, /Hali bajarilgan/);
  for (const t of ["X1", "X2"]) {
    await store.createTask({ userId: USER, title: t, kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  }
  const [x1, x2] = await store.listOpen(USER);
  await store.markDone(USER, x1.id, new Date(NOW.getTime() - 3600_000));
  await store.markDone(USER, x2.id, new Date(NOW.getTime() - 3 * 24 * 3600_000));
  await handleUpdate(text("/done"), deps);
  assert.match(tg.last.text, /Bugun: 1 ta/);
  assert.match(tg.last.text, /X1/);
  assert.match(tg.last.text, /Oxirgi 7 kun: 2 ta/);
});

test("Bajarilganlar views: week by day, all with total", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (const t of ["Y1", "Y2", "Y3"]) {
    await store.createTask({ userId: USER, title: t, kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  }
  const [y1, y2, y3] = await store.listOpen(USER);
  await store.markDone(USER, y1.id, new Date(NOW.getTime() - 3600_000));
  await store.markDone(USER, y2.id, new Date(NOW.getTime() - 2 * 24 * 3600_000));
  await store.markDone(USER, y3.id, new Date(NOW.getTime() - 30 * 24 * 3600_000));
  await handleUpdate(press("dv:week"), deps);
  assert.match(tg.last.text, /Oxirgi 7 kun: 2 ta/);
  assert.match(tg.last.text, /\(bugun\)/);
  assert.ok(!tg.last.text.includes("Y3"));
  await handleUpdate(press("dv:all"), deps);
  assert.match(tg.last.text, /Jami bajarilgan: 3 ta/);
  assert.ok(tg.last.text.includes("Y3"));
  assert.match(JSON.stringify(tg.last.kb), /• Hammasi/);
});

test("second skip asks for a smaller step; the typed step is saved on the task", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await store.createTask({ userId: USER, title: "Katta ish", kind: "goal", quadrant: 1, deadline: null, firstStep: "eski qadam", firstStepAt: null });
  const [t] = await store.listOpen(USER);

  await handleUpdate(press(`sk:${t.id}:p`), deps);
  assert.ok(!tg.last.text.includes("kichik, 2 daqiqalik")); // 1st skip: no question
  assert.equal(store.sessions.size, 0);

  await handleUpdate(press(`sk:${t.id}:p`), deps);
  assert.match(tg.last.text, /2 marta kechiktirildi/);
  assert.equal(store.sessions.get(USER)?.step, "shrink");

  await handleUpdate(text("daftarni ochaman"), deps);
  assert.match(tg.last.text, /Saqlandi/);
  assert.equal((await store.getTask(USER, t.id))!.firstStep, "daftarni ochaman");
  assert.equal(store.sessions.size, 0);
});

test("shrink: '-' keeps the task unchanged", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await store.createTask({ userId: USER, title: "Ish", kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  const [t] = await store.listOpen(USER);
  await handleUpdate(press(`sk:${t.id}`), deps);
  await handleUpdate(press(`sk:${t.id}`), deps);
  await handleUpdate(text("-"), deps);
  assert.match(tg.last.text, /o'zgarishsiz/);
  assert.equal((await store.getTask(USER, t.id))!.firstStep, null);
});

test("kind buttons: only one-off, goal, explore", async () => {
  const { deps, tg } = makeDeps(NOW);
  await handleUpdate(text("Biror ish"), deps);
  const data = (tg.last.kb ?? []).flat().map((b) => b.callback_data);
  assert.deepEqual(data, ["k:oneoff", "k:goal", "k:explore"]);
});

test("explore: kind -> quadrant -> days -> start -> saved with deadline; verdict asked at the end", async () => {
  const { deps, store, tg, clock } = makeDeps(NOW); // 2026-12-09 10:00 Tashkent
  await handleUpdate(text("AI film vositasi"), deps);
  await handleUpdate(press("k:explore"), deps);
  await handleUpdate(press("q:3"), deps);
  assert.match(tg.last.text, /Necha kun/);
  await handleUpdate(press("e:7"), deps);
  assert.match(tg.last.text, /Birinchi 5 daqiqa/);
  await handleUpdate(press("s:none"), deps);
  const [t] = await store.listOpen(USER);
  assert.equal(t.kind, "explore");
  assert.equal(t.deadline, "2026-12-16");
  assert.match(tg.last.text, /xulosa so'rayman/);

  clock.now = new Date("2026-12-15T05:00:00Z"); // before the deadline
  assert.equal((await runTick(deps)).explorationsAsked, 0);
  clock.now = new Date("2026-12-16T02:00:00Z"); // deadline day, after 06:00 Tashkent
  assert.equal((await runTick(deps)).explorationsAsked, 1);
  assert.match(tg.last.text, /Muddat tugadi/);
  assert.equal((await runTick(deps)).explorationsAsked, 0); // once per day
  clock.now = new Date("2026-12-17T02:00:00Z");
  assert.equal((await runTick(deps)).explorationsAsked, 1); // asked again next day if unanswered
});

test("explore verdict: stop / continue / extend", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (const title of ["E1", "E2", "E3"]) {
    const t = await store.createTask({ userId: USER, title, kind: "explore", quadrant: 3, deadline: "2026-12-09", firstStep: null, firstStepAt: null });
    void t;
  }
  const [e1, e2, e3] = await store.listOpen(USER);
  await handleUpdate(press(`xt:${e1.id}`), deps);
  assert.equal((await store.getTask(USER, e1.id))!.outcome, "stopped");
  assert.equal((await store.getTask(USER, e1.id))!.done, true);

  await handleUpdate(press(`xk:${e2.id}`), deps);
  const c = (await store.getTask(USER, e2.id))!;
  assert.equal(c.kind, "goal");
  assert.equal(c.deadline, null);

  await handleUpdate(press(`xm:${e3.id}`), deps);
  assert.equal((await store.getTask(USER, e3.id))!.deadline, "2026-12-16");

  await handleUpdate(press(`xt:${e1.id}`), deps); // pressing again does nothing
  assert.match(tg.answers.at(-1) ?? "", /yopilgan/);

  await handleUpdate(press("dv:all"), deps);
  assert.match(tg.last.text, /E1 <i>\(to'xtatildi\)<\/i>/);
});

test("list: 20 per page, full titles", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (let i = 0; i < 45; i++) {
    await store.createTask({ userId: USER, title: `Vazifa ${i}`, kind: "goal", quadrant: ((i % 4) + 1) as 1 | 2 | 3 | 4, deadline: null, firstStep: null, firstStepAt: null });
  }
  await handleUpdate(text("📋 Barcha vazifalar"), deps);
  assert.match(tg.last.text, /Sahifa 1\/3 · jami 45 ta/);
  assert.equal((tg.last.kb ?? []).length, 21); // 20 tasks + navigation row
  await handleUpdate(press("lp:2"), deps);
  assert.match(tg.last.text, /Sahifa 3\/3/);
  assert.equal((tg.last.kb ?? []).length, 6); // 5 tasks + navigation row
  await handleUpdate(press("lp:99"), deps); // out of range is clamped
  assert.match(tg.last.text, /Sahifa 3\/3/);
});

test("list with 200-character titles: every page fits one Telegram message and nothing is lost", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  for (let i = 0; i < 45; i++) {
    const title = `${i}`.padEnd(200, "&"); // 200 chars; every & becomes &amp; in HTML
    await store.createTask({ userId: USER, title, kind: "goal", quadrant: ((i % 4) + 1) as 1 | 2 | 3 | 4, deadline: "2026-12-30", firstStep: null, firstStepAt: null });
  }
  await handleUpdate(text("📋 Barcha vazifalar"), deps);
  const total = Number(/Sahifa 1\/(\d+)/.exec(tg.last.text)![1]);
  assert.ok(total > 3); // long titles need more pages than 45/20
  const seen = new Set<number>();
  for (let p = 0; p < total; p++) {
    if (p > 0) await handleUpdate(press(`lp:${p}`), deps);
    assert.ok(tg.last.text.length < 4096, `page ${p} has ${tg.last.text.length} chars`);
    assert.ok((tg.last.kb ?? []).length <= 21);
    for (const m of tg.last.text.matchAll(/^(\d+)\. /gm)) seen.add(Number(m[1]));
  }
  assert.equal(seen.size, 45); // every task appears on exactly one page
});

test("plan and done lines show the kind symbol", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await store.createTask({ userId: USER, title: "Bir ish", kind: "oneoff", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  await store.createTask({ userId: USER, title: "Katta maqsad", kind: "goal", quadrant: 1, deadline: null, firstStep: null, firstStepAt: null });
  await handleUpdate(text("/today"), deps);
  assert.match(tg.last.text, /1\. 📌 Bir ish/);
  assert.match(tg.last.text, /2\. 🎯 Katta maqsad/);
  const [a] = await store.listPlan(USER, "2026-12-09");
  await handleUpdate(press(`dn:${a.id}:p`), deps);
  assert.match(tg.last.text, /✅ 📌 <s>Bir ish<\/s>/);
  await handleUpdate(text("🏆 Bajarilganlar"), deps);
  assert.match(tg.last.text, /✅ 📌 Bir ish/);
});

test("/start installs the bottom menu; menu buttons act like commands", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("/start"), deps);
  assert.equal(tg.menus.length, 1);
  assert.deepEqual(tg.menus[0].rows.flat(), ["📋 Barcha vazifalar", "🌅 Bugungi reja", "➕ Vazifa qo'shish", "🏆 Bajarilganlar", "ℹ️ Yordam"]);

  await handleUpdate(text("📋 Barcha vazifalar"), deps);
  assert.match(tg.last.text, /Ro'yxat bo'sh/);
  await handleUpdate(text("🌅 Bugungi reja"), deps);
  assert.match(tg.last.text, /reja bo'sh/);
  await handleUpdate(text("➕ Vazifa qo'shish"), deps);
  assert.match(tg.last.text, /Vazifa matnini yozing/);
  assert.equal(store.sessions.size, 0); // a menu button must not become a task title
  await handleUpdate(text("ℹ️ Yordam"), deps);
  assert.equal(tg.menus.length, 2);
});

test("quadrant buttons are the four Russian uppercase labels", async () => {
  const { deps, tg } = makeDeps(NOW);
  await handleUpdate(text("X"), deps);
  await handleUpdate(press("k:goal"), deps);
  const labels = tg.last.kb!.flat().map((b) => b.text);
  assert.equal(labels.length, 4);
  assert.ok(labels[0].endsWith("ВАЖНЫЕ СРОЧНЫЕ") && !labels[0].includes("НЕ"));
  assert.ok(labels[1].endsWith("НЕВАЖНЫЕ СРОЧНЫЕ"));
  assert.ok(labels[2].endsWith("ВАЖНЫЕ НЕСРОЧНЫЕ"));
  assert.ok(labels[3].endsWith("НЕВАЖНЫЕ НЕСРОЧНЫЕ"));
});

test("arrows tell you what happened: alone, edge, moved; card shows the position", async () => {
  const { deps, store, tg } = makeDeps(NOW);
  await handleUpdate(text("A"), deps);
  await handleUpdate(press("k:habit"), deps);
  await handleUpdate(press("q:1"), deps);
  const [a] = await store.listOpen(USER);

  await handleUpdate(press(`up:${a.id}`), deps);
  assert.equal(tg.answers.at(-1), "Bu kvadrantda boshqa vazifa yo'q");

  await handleUpdate(text("B"), deps);
  await handleUpdate(press("k:habit"), deps);
  await handleUpdate(press("q:1"), deps);

  await handleUpdate(press(`up:${a.id}`), deps);
  assert.equal(tg.answers.at(-1), "Allaqachon eng tepada");
  assert.match(tg.last.text, /o'rni: 1\/2/);

  await handleUpdate(press(`dw:${a.id}`), deps);
  assert.equal(tg.answers.at(-1), "⬇️ Pastga tushdi");
  assert.match(tg.last.text, /o'rni: 2\/2/);

  await handleUpdate(press(`dw:${a.id}`), deps);
  assert.equal(tg.answers.at(-1), "Allaqachon eng pastda");
});
