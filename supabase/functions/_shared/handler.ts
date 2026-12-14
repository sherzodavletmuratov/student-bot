import type { Deps, Draft, Kind, Quadrant, Step, Update } from "./types.ts";
import { ensurePlan } from "./plan.ts";
import {
  cardKb,
  confirmDeleteKb,
  deadlineFromChoice,
  type DeadlineChoice,
  deadlineKb,
  exploreDaysKb,
  type DoneView,
  doneKb,
  esc,
  formatDate,
  formatDone,
  formatHM,
  formatList,
  formatPlan,
  formatTask,
  kindKb,
  listKb,
  addDays,
  localDate,
  MENU_COMMAND,
  MENU_ROWS,
  parseDate,
  parseTime,
  pickKb,
  placeIndex,
  planKb,
  QUADRANT_LABEL,
  quadrantKb,
  sortOpen,
  startFromChoice,
  startFromTime,
  type StartChoice,
  startKb,
  verdictKb,
} from "./logic.ts";

const MAX_TITLE = 200;
const TEXT_STEPS: Step[] = ["deadline_custom", "start_custom", "first_step", "shrink"];

const HELP =
  "<b>Vazifa bot</b>\n\n" +
  "Oddiy matn yozing — bu yangi vazifa bo'ladi. Keyin 2 ta tugma: turi va muhimligi.\n\n" +
  "Pastdagi tugmalar yoki buyruqlar:\n" +
  "/list — barcha vazifalar\n" +
  "/today — bugungi reja\n" +
  "/done — bajarilganlar\n" +
  "/add — yangi vazifa\n" +
  "/cancel — joriy qo'shishni bekor qilish";

export async function handleUpdate(update: Update, deps: Deps): Promise<void> {
  if (update.message?.text && update.message.from) {
    const { from, chat, text } = update.message;
    if (from.id !== deps.allowedUserId) return;
    await onText(deps, from.id, chat.id, text);
    return;
  }
  const cb = update.callback_query;
  if (cb?.data && cb.message) {
    if (cb.from.id !== deps.allowedUserId) return;
    await onCallback(deps, cb.from.id, cb.message.chat.id, cb.message.message_id, cb.id, cb.data);
  }
}

// ---------- text messages ----------

async function onText(deps: Deps, userId: number, chatId: number, raw: string) {
  const { store, tg } = deps;
  const trimmed = raw.trim();
  if (!trimmed) return;
  const text = MENU_COMMAND[trimmed] ?? trimmed;

  if (text.startsWith("/")) {
    const cmd = text.split(/[\s@]/)[0].toLowerCase();
    if (cmd === "/list") return sendList(deps, userId, chatId);
    if (cmd === "/today" || cmd === "/plan") return sendPlan(deps, userId, chatId);
    if (cmd === "/done") return sendDone(deps, userId, chatId);
    if (cmd === "/cancel") {
      await store.clearSession(userId);
      return tg.send(chatId, "Bekor qilindi.");
    }
    if (cmd === "/add") return tg.send(chatId, "✍️ Vazifa matnini yozing — keyin turi va muhimligini tanlaysiz.");
    return tg.sendMenu(chatId, HELP, MENU_ROWS);
  }

  const session = await store.getSession(userId);
  if (session && TEXT_STEPS.includes(session.step)) {
    return onTextStep(deps, userId, chatId, session.step, session.draft, text);
  }

  if (text.length > MAX_TITLE) {
    return tg.send(chatId, `Juda uzun (${text.length} belgi). ${MAX_TITLE} belgigacha yozing.`);
  }
  await store.setSession({ userId, step: "kind", draft: { title: text } });
  await tg.send(chatId, `📝 <b>${esc(text)}</b>\n\nBu qanday vazifa?`, kindKb());
}

async function onTextStep(
  deps: Deps,
  userId: number,
  chatId: number,
  step: Step,
  draft: Draft,
  text: string,
) {
  const { store, tg, now } = deps;
  if (step === "deadline_custom") {
    const date = parseDate(text, localDate(now()));
    if (!date) return tg.send(chatId, "Sana tushunarsiz. Masalan: 25.12 yoki 25.12.2026");
    await store.setSession({ userId, step: "start", draft: { ...draft, deadline: date } });
    return askStart(deps, chatId);
  }
  if (step === "start_custom") {
    const hm = parseTime(text);
    if (!hm) return tg.send(chatId, "Vaqt tushunarsiz. Masalan: 18:30");
    const at = startFromTime(hm, now());
    return saveDraft(deps, userId, chatId, { ...draft, firstStepAt: at.toISOString() });
  }
  if (step === "shrink") {
    await store.clearSession(userId);
    if (text === "-" || !draft.taskId) return tg.send(chatId, "Mayli, vazifa o'zgarishsiz qoldi.");
    const small = text.slice(0, MAX_TITLE);
    await store.setFirstStep(userId, draft.taskId, small);
    return tg.send(
      chatId,
      `👣 Saqlandi: <b>${esc(small)}</b>\nKeyingi safar vazifa shu kichik qadam bilan chiqadi. Faqat shuni qiling.`,
    );
  }
  if (step === "first_step") {
    const firstStep = text === "-" ? null : text.slice(0, MAX_TITLE);
    return saveDraft(deps, userId, chatId, { ...draft, firstStep });
  }
}

// ---------- callbacks ----------

async function onCallback(
  deps: Deps,
  userId: number,
  chatId: number,
  messageId: number,
  cbId: string,
  data: string,
) {
  const { store, tg, now } = deps;
  const [action, arg, extra] = data.split(":");
  const fromPlan = extra === "p";

  // --- add-task wizard ---
  if (["k", "q", "d", "s", "e"].includes(action)) {
    const session = await store.getSession(userId);
    const expected: Record<string, Step> = { k: "kind", q: "quadrant", d: "deadline", s: "start", e: "days" };
    if (!session || session.step !== expected[action]) {
      return tg.answer(cbId, "Bu tugma eskirgan. Vazifani qaytadan yozing.");
    }
    await tg.answer(cbId);
    const draft = session.draft;

    if (action === "k") {
      await store.setSession({ userId, step: "quadrant", draft: { ...draft, kind: arg as Kind } });
      return tg.edit(chatId, messageId, `📝 <b>${esc(draft.title ?? "")}</b>\n\nQanchalik muhim va shoshilinch?`, quadrantKb());
    }
    if (action === "q") {
      const next: Draft = { ...draft, quadrant: Number(arg) as Quadrant };
      if (next.kind === "oneoff") {
        await store.setSession({ userId, step: "deadline", draft: next });
        return tg.edit(chatId, messageId, "📅 <b>Deadline qachon?</b>", deadlineKb());
      }
      if (next.kind === "explore") {
        await store.setSession({ userId, step: "days", draft: next });
        return tg.edit(chatId, messageId, "🔬 <b>Necha kun sinab ko'rasiz?</b>\nMuddat tugaganda xulosa so'rayman.", exploreDaysKb());
      }
      if (next.kind === "goal") {
        await store.setSession({ userId, step: "first_step", draft: next });
        return tg.edit(chatId, messageId, "👣 <b>Birinchi kichik qadam nima?</b>\nMatn yozing (yoki «-» o'tkazib yuborish uchun).");
      }
      return saveDraft(deps, userId, chatId, next, messageId);
    }
    if (action === "e") {
      const deadline = addDays(localDate(now()), Number(arg));
      await store.setSession({ userId, step: "start", draft: { ...draft, deadline } });
      return askStart(deps, chatId, messageId);
    }
    if (action === "d") {
      if (arg === "custom") {
        await store.setSession({ userId, step: "deadline_custom", draft });
        return tg.edit(chatId, messageId, "📅 Sanani yozing. Masalan: 25.12 yoki 25.12.2026");
      }
      const deadline = deadlineFromChoice(arg as DeadlineChoice, localDate(now()));
      await store.setSession({ userId, step: "start", draft: { ...draft, deadline } });
      return askStart(deps, chatId, messageId);
    }
    if (action === "s") {
      if (arg === "custom") {
        await store.setSession({ userId, step: "start_custom", draft });
        return tg.edit(chatId, messageId, "⏰ Vaqtni yozing. Masalan: 18:30");
      }
      const at = startFromChoice(arg as StartChoice, now());
      return saveDraft(deps, userId, chatId, { ...draft, firstStepAt: at ? at.toISOString() : null }, messageId);
    }
  }

  // --- list / card actions ---
  if (action === "ls") {
    await tg.answer(cbId);
    return showList(deps, userId, chatId, messageId);
  }
  if (action === "lp") {
    await tg.answer(cbId);
    return showList(deps, userId, chatId, messageId, Number(arg) || 0);
  }
  if (action === "t") {
    const task = await store.getTask(userId, arg);
    if (!task || task.done) {
      await tg.answer(cbId, "Vazifa topilmadi.");
      return showList(deps, userId, chatId, messageId);
    }
    await tg.answer(cbId);
    return tg.edit(chatId, messageId, formatTask(task, await positionOf(deps, userId, task)), cardKb(task));
  }
  if (action === "dn") {
    const task = await store.getTask(userId, arg);
    if (!task || task.done) {
      await tg.answer(cbId, "Allaqachon bajarilgan yoki topilmadi.");
    } else {
      await store.markDone(userId, arg, now());
      await tg.answer(cbId, "✅ Bajarildi!");
    }
    return fromPlan ? showPlan(deps, userId, chatId, messageId) : showList(deps, userId, chatId, messageId);
  }
  if (action === "sk") {
    const today = localDate(now());
    const skips = await store.skipTask(userId, arg, today);
    if (fromPlan) {
      const plan = await ensurePlan(deps, userId);
      await store.setPlan(userId, today, plan.filter((t) => t.id !== arg).map((t) => t.id));
    }
    await tg.answer(cbId, "Bugun o'tkazib yuborildi.");
    if (fromPlan) await showPlan(deps, userId, chatId, messageId);
    else await showList(deps, userId, chatId, messageId);
    // 2nd, 4th, 6th... skip: ask the user to make the task smaller
    if (skips >= 2 && skips % 2 === 0) {
      const task = await store.getTask(userId, arg);
      if (task) {
        await store.setSession({ userId, step: "shrink", draft: { title: task.title, taskId: arg } });
        await tg.send(
          chatId,
          `🪜 <b>${esc(task.title)}</b> ${skips} marta kechiktirildi.\n\n` +
            "Uni osonlashtiramiz: eng kichik, 2 daqiqalik qadam nima? Masalan: «daftarni ochaman».\n" +
            "Matn yozing (yoki «-» o'zgartirmaslik uchun).",
        );
      }
    }
    return;
  }
  if (action === "xk" || action === "xt" || action === "xm") {
    const task = await store.getTask(userId, arg);
    if (!task || task.done || task.kind !== "explore") {
      await tg.answer(cbId, "Bu izlanish allaqachon yopilgan.");
      return;
    }
    await tg.answer(cbId);
    if (action === "xt") {
      await store.patchTask(userId, arg, { done: true, doneAt: now().toISOString(), outcome: "stopped" });
      return tg.edit(chatId, messageId, `🛑 <b>${esc(task.title)}</b>\nTo'xtatildi. Bajarilganlar ro'yxatida «to'xtatildi» belgisi bilan qoladi.`);
    }
    if (action === "xk") {
      await store.patchTask(userId, arg, { kind: "goal", deadline: null, exploreAskedOn: null });
      return tg.edit(chatId, messageId, `🚀 <b>${esc(task.title)}</b>\nDavom etamiz: endi bu <b>Maqsad</b> turida. Ro'yxatda o'z kvadrantida turadi.`);
    }
    const until = addDays(localDate(now()), 7);
    await store.patchTask(userId, arg, { deadline: until, exploreAskedOn: null });
    return tg.edit(chatId, messageId, `⏳ <b>${esc(task.title)}</b>\nMuddat 7 kunga uzaytirildi (${formatDate(until)}).`);
  }
  if (action === "pa") {
    await tg.answer(cbId);
    const inPlan = new Set((await ensurePlan(deps, userId)).map((t) => t.id));
    const candidates = sortOpen(await store.listOpen(userId)).filter((t) => !inPlan.has(t.id));
    const text = candidates.length
      ? "➕ <b>Qaysi vazifani rejaga qo'shamiz?</b>"
      : "Rejaga qo'shadigan boshqa ochiq vazifa yo'q.";
    return tg.edit(chatId, messageId, text, pickKb(candidates));
  }
  if (action === "pb") {
    await tg.answer(cbId);
    return showPlan(deps, userId, chatId, messageId);
  }
  if (action === "pi") {
    const [plan, task] = await Promise.all([ensurePlan(deps, userId), store.getTask(userId, arg)]);
    if (!task || task.done) {
      await tg.answer(cbId, "Vazifa topilmadi.");
    } else if (plan.some((t) => t.id === arg)) {
      await tg.answer(cbId, "Bu vazifa allaqachon rejada.");
    } else {
      await store.setPlan(userId, localDate(now()), [...plan.map((t) => t.id), arg]);
      await tg.answer(cbId, "➕ Rejaga qo'shildi");
    }
    return showPlan(deps, userId, chatId, messageId);
  }
  if (action === "pu" || action === "pd") {
    const up = action === "pu";
    const plan = await ensurePlan(deps, userId);
    const i = plan.findIndex((t) => t.id === arg && !t.done);
    let j = i;
    do j += up ? -1 : 1; while (j >= 0 && j < plan.length && plan[j].done);
    if (i === -1) {
      await tg.answer(cbId, "Vazifa topilmadi.");
    } else if (j < 0 || j >= plan.length) {
      await tg.answer(cbId, up ? "Allaqachon rejaning boshida" : "Allaqachon rejaning oxirida");
    } else {
      [plan[i], plan[j]] = [plan[j], plan[i]];
      await store.setPlan(userId, localDate(now()), plan.map((t) => t.id));
      await tg.answer(cbId, up ? "⬆️ Yuqoriga ko'tarildi" : "⬇️ Pastga tushdi");
    }
    return showPlan(deps, userId, chatId, messageId);
  }
  if (action === "dv") {
    await tg.answer(cbId);
    const view = (["today", "week", "all"].includes(arg) ? arg : "today") as DoneView;
    const moment = now();
    const done = await store.listDone(userId, doneSince(view, moment));
    return tg.edit(chatId, messageId, formatDone(done, localDate(moment), view), doneKb(view));
  }
  if (action === "go") {
    return tg.answer(cbId, "Zo'r! Faqat 5 daqiqa 💪");
  }
  if (action === "rm") {
    await tg.answer(cbId);
    const task = await store.getTask(userId, arg);
    if (!task) return showList(deps, userId, chatId, messageId);
    return tg.edit(chatId, messageId, `O'chirilsinmi?\n\n<b>${esc(task.title)}</b>`, confirmDeleteKb(arg));
  }
  if (action === "rmy") {
    await store.deleteTask(userId, arg);
    await tg.answer(cbId, "🗑 O'chirildi");
    return showList(deps, userId, chatId, messageId);
  }
  if (action === "up" || action === "dw") {
    const up = action === "up";
    const result = await move(deps, userId, arg, up ? -1 : 1);
    await tg.answer(
      cbId,
      result === "alone"
        ? "Bu kvadrantda boshqa vazifa yo'q"
        : result === "edge"
        ? (up ? "Allaqachon eng tepada" : "Allaqachon eng pastda")
        : result === "moved"
        ? (up ? "⬆️ Yuqoriga ko'tarildi" : "⬇️ Pastga tushdi")
        : undefined,
    );
    const task = await store.getTask(userId, arg);
    if (!task) return showList(deps, userId, chatId, messageId);
    return tg.edit(chatId, messageId, formatTask(task, await positionOf(deps, userId, task)), cardKb(task));
  }
  await tg.answer(cbId);
}

// ---------- helpers ----------

async function askStart(deps: Deps, chatId: number, messageId?: number) {
  const text = "⏰ <b>Birinchi 5 daqiqani qachon boshlaysiz?</b>\nO'sha vaqtda eslataman.";
  if (messageId) return deps.tg.edit(chatId, messageId, text, startKb());
  return deps.tg.send(chatId, text, startKb());
}

async function saveDraft(deps: Deps, userId: number, chatId: number, d: Draft, messageId?: number) {
  const { store, tg } = deps;
  if (!d.title || !d.kind || !d.quadrant) {
    await store.clearSession(userId);
    return tg.send(chatId, "Xatolik: ma'lumot to'liq emas. Vazifani qaytadan yozing.");
  }
  const created = await store.createTask({
    userId,
    title: d.title,
    kind: d.kind,
    quadrant: d.quadrant,
    deadline: d.deadline ?? null,
    firstStep: d.firstStep ?? null,
    firstStepAt: d.firstStepAt ?? null,
  });
  const same = (await store.listOpen(userId)).filter((t) => t.quadrant === d.quadrant && t.id !== created.id);
  const idx = placeIndex(same, created.deadline);
  const order = [...same.slice(0, idx), created, ...same.slice(idx)];
  await store.setRanks(order.map((t, i) => ({ id: t.id, rank: i + 1 })));
  await store.clearSession(userId);

  const lines = [`✅ <b>Botga yuklandi:</b> ${esc(created.title)}`, QUADRANT_LABEL[created.quadrant]];
  if (created.kind === "explore") lines.push("🔬 Izlanish: muddat tugaganda xulosa so'rayman.");
  if (created.deadline) lines.push(`📅 Deadline: ${formatDate(created.deadline)}`);
  if (created.firstStepAt) {
    lines.push(`⏰ Birinchi 5 daqiqa: ${formatDate(localDate(new Date(created.firstStepAt)))} ${formatHM(created.firstStepAt)} — o'sha vaqtda eslataman.`);
  } else {
    lines.push("🌅 Ertalabki rejada (06:00) chiqadi.");
  }
  lines.push("\nEndi bu mening zimmamda — xotirangda saqlash shart emas.");
  const text = lines.join("\n");
  if (messageId) return tg.edit(chatId, messageId, text);
  return tg.send(chatId, text);
}

async function positionOf(deps: Deps, userId: number, task: { id: string; quadrant: Quadrant }) {
  const group = sortOpen(await deps.store.listOpen(userId)).filter((t) => t.quadrant === task.quadrant);
  return { index: group.findIndex((t) => t.id === task.id) + 1, size: group.length };
}

type MoveResult = "moved" | "edge" | "alone" | "missing";

async function move(deps: Deps, userId: number, id: string, delta: -1 | 1): Promise<MoveResult> {
  const open = sortOpen(await deps.store.listOpen(userId));
  const task = open.find((t) => t.id === id);
  if (!task) return "missing";
  const group = open.filter((t) => t.quadrant === task.quadrant);
  if (group.length === 1) return "alone";
  const i = group.findIndex((t) => t.id === id);
  const j = i + delta;
  if (j < 0 || j >= group.length) return "edge";
  [group[i], group[j]] = [group[j], group[i]];
  await deps.store.setRanks(group.map((t, k) => ({ id: t.id, rank: k + 1 })));
  return "moved";
}

async function sendList(deps: Deps, userId: number, chatId: number) {
  const open = await deps.store.listOpen(userId);
  await deps.tg.send(chatId, formatList(open), listKb(open));
}

async function showList(deps: Deps, userId: number, chatId: number, messageId: number, page = 0) {
  const open = await deps.store.listOpen(userId);
  await deps.tg.edit(chatId, messageId, formatList(open, page), listKb(open, page));
}

export async function sendPlan(deps: Deps, userId: number, chatId: number) {
  const plan = await ensurePlan(deps, userId);
  await deps.tg.send(chatId, formatPlan(plan), planKb(plan));
}

async function showPlan(deps: Deps, userId: number, chatId: number, messageId: number) {
  const plan = await ensurePlan(deps, userId);
  await deps.tg.edit(chatId, messageId, formatPlan(plan), planKb(plan));
}

function doneSince(view: DoneView, now: Date): string {
  return view === "all" ? "1970-01-01T00:00:00Z" : new Date(now.getTime() - 8 * 24 * 3600 * 1000).toISOString();
}

async function sendDone(deps: Deps, userId: number, chatId: number) {
  const now = deps.now();
  const done = await deps.store.listDone(userId, doneSince("today", now));
  await deps.tg.send(chatId, formatDone(done, localDate(now)), doneKb("today"));
}
