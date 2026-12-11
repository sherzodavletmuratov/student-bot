import type { Keyboard, Kind, Quadrant, Task } from "./types.ts";

// ---------- time (Asia/Tashkent is UTC+5 all year, no DST) ----------

export const TZ_OFFSET_MIN = 5 * 60;
export const PLAN_HOUR_LOCAL = 6;
export const MAX_PLAN = 3;

const pad = (n: number) => String(n).padStart(2, "0");
const shifted = (d: Date) => new Date(d.getTime() + TZ_OFFSET_MIN * 60_000);

export function localDate(d: Date): string {
  const s = shifted(d);
  return `${s.getUTCFullYear()}-${pad(s.getUTCMonth() + 1)}-${pad(s.getUTCDate())}`;
}

export function localMinutes(d: Date): number {
  const s = shifted(d);
  return s.getUTCHours() * 60 + s.getUTCMinutes();
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function localToUtc(date: string, hm: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, h, mi) - TZ_OFFSET_MIN * 60_000);
}

export function formatHM(iso: string): string {
  const s = shifted(new Date(iso));
  return `${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}`;
}

export function formatDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

export function parseTime(text: string): string | null {
  const m = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(text.trim());
  return m ? `${pad(Number(m[1]))}:${m[2]}` : null;
}

/** Accepts DD.MM or DD.MM.YYYY. Returns YYYY-MM-DD, never in the past. */
export function parseDate(text: string, today: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/.exec(text.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const explicitYear = m[3] !== undefined;
  let year = explicitYear ? Number(m[3]) : Number(today.slice(0, 4));
  const build = (y: number) => {
    const t = new Date(Date.UTC(y, month - 1, day));
    if (t.getUTCMonth() !== month - 1 || t.getUTCDate() !== day) return null;
    return `${y}-${pad(month)}-${pad(day)}`;
  };
  let result = build(year);
  if (result && result < today && !explicitYear) {
    year += 1;
    result = build(year);
  }
  if (!result || result < today) return null;
  return result;
}

export type DeadlineChoice = "today" | "tomorrow" | "week" | "none";
export function deadlineFromChoice(choice: DeadlineChoice, today: string): string | null {
  if (choice === "today") return today;
  if (choice === "tomorrow") return addDays(today, 1);
  if (choice === "week") return addDays(today, 7);
  return null;
}

export type StartChoice = "1h" | "eve" | "morning" | "none";
/** Returns the UTC moment of the "first 5 minutes" reminder, or null. */
export function startFromChoice(choice: StartChoice, now: Date): Date | null {
  const today = localDate(now);
  if (choice === "1h") return new Date(now.getTime() + 60 * 60_000);
  if (choice === "eve") {
    const t = localToUtc(today, "18:00");
    return t > now ? t : localToUtc(addDays(today, 1), "18:00");
  }
  if (choice === "morning") return localToUtc(addDays(today, 1), pad(PLAN_HOUR_LOCAL) + ":00");
  return null;
}

/** HH:MM today, or tomorrow if that time already passed. */
export function startFromTime(hm: string, now: Date): Date {
  const today = localDate(now);
  const t = localToUtc(today, hm);
  return t > now ? t : localToUtc(addDays(today, 1), hm);
}

// ---------- ordering & plan ----------

export function sortOpen(tasks: Task[]): Task[] {
  return [...tasks].sort(
    (a, b) =>
      a.quadrant - b.quadrant ||
      a.rank - b.rank ||
      a.createdAt.localeCompare(b.createdAt),
  );
}

/**
 * Where a new task goes inside its quadrant (`existing` is already ranked):
 * before the first task with a later deadline (or no deadline).
 * A task without a deadline goes to the end.
 */
export function placeIndex(existing: Task[], deadline: string | null): number {
  if (deadline === null) return existing.length;
  const i = existing.findIndex((t) => t.deadline === null || t.deadline > deadline);
  return i === -1 ? existing.length : i;
}

/** Up to MAX_PLAN tasks: those whose first step is today, then by priority. */
export function buildPlan(open: Task[], today: string, max = MAX_PLAN): Task[] {
  const candidates = sortOpen(open).filter((t) => t.skippedOn !== today);
  const scheduled = candidates
    .filter((t) => t.firstStepAt !== null && localDate(new Date(t.firstStepAt)) === today)
    .sort((a, b) => a.firstStepAt!.localeCompare(b.firstStepAt!));
  const ids = new Set(scheduled.map((t) => t.id));
  const rest = candidates.filter((t) => !ids.has(t.id));
  return [...scheduled, ...rest].slice(0, max);
}

// ---------- text ----------

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const QUADRANT_LABEL: Record<Quadrant, string> = {
  1: "🔴 1 · ВАЖНЫЕ СРОЧНЫЕ",
  2: "🟠 2 · НЕВАЖНЫЕ СРОЧНЫЕ",
  3: "🟡 3 · ВАЖНЫЕ НЕСРОЧНЫЕ",
  4: "⚪ 4 · НЕВАЖНЫЕ НЕСРОЧНЫЕ",
};

/** Persistent bottom keyboard. Each button sends its text; MENU_COMMAND maps it to a command. */
export const MENU_ROWS: string[][] = [
  ["📋 Barcha vazifalar", "🌅 Bugungi reja"],
  ["➕ Vazifa qo'shish", "ℹ️ Yordam"],
];

export const MENU_COMMAND: Record<string, string> = {
  "📋 Barcha vazifalar": "/list",
  "🌅 Bugungi reja": "/today",
  "➕ Vazifa qo'shish": "/add",
  "ℹ️ Yordam": "/help",
};

export const KIND_LABEL: Record<Kind, string> = {
  oneoff: "Bir martalik",
  goal: "Maqsad",
  habit: "Odat",
  learn: "O'rganish",
};

export function formatList(open: Task[]): string {
  if (open.length === 0) return "Ro'yxat bo'sh. Yangi vazifa uchun shunchaki matn yozing.";
  const sorted = sortOpen(open);
  const lines: string[] = [];
  let current: Quadrant | null = null;
  sorted.forEach((t, i) => {
    if (t.quadrant !== current) {
      current = t.quadrant;
      lines.push(`${lines.length ? "\n" : ""}<b>${QUADRANT_LABEL[t.quadrant]}</b>`);
    }
    const dl = t.deadline ? ` · 📅 ${formatDate(t.deadline)}` : "";
    lines.push(`${i + 1}. ${esc(t.title)} <i>(${KIND_LABEL[t.kind]})</i>${dl}`);
  });
  return lines.join("\n");
}

export function formatTask(t: Task, pos?: { index: number; size: number }): string {
  const parts = [
    `<b>${esc(t.title)}</b>`,
    QUADRANT_LABEL[t.quadrant],
    `Tur: ${KIND_LABEL[t.kind]}`,
  ];
  if (pos) parts.push(`📍 Kvadrantdagi o'rni: ${pos.index}/${pos.size}`);
  if (t.deadline) parts.push(`📅 Deadline: ${formatDate(t.deadline)}`);
  if (t.firstStep) parts.push(`👣 Birinchi qadam: ${esc(t.firstStep)}`);
  if (t.firstStepAt) parts.push(`⏰ Birinchi 5 daqiqa: ${formatDate(localDate(new Date(t.firstStepAt)))} ${formatHM(t.firstStepAt)}`);
  return parts.join("\n");
}

export function formatPlan(plan: Task[]): string {
  if (plan.length === 0) return "🌅 Bugun reja bo'sh. Yangi vazifa uchun shunchaki matn yozing.";
  const lines = plan.map((t, i) => {
    const hint = t.firstStep
      ? `\n   👣 ${esc(t.firstStep)}`
      : t.firstStepAt
      ? `\n   ⏰ ${formatHM(t.firstStepAt)}`
      : "";
    return `${i + 1}. ${esc(t.title)}${hint}`;
  });
  return `🌅 <b>Bugungi reja</b>\n\n${lines.join("\n")}`;
}

// ---------- keyboards ----------

const btn = (text: string, data: string) => ({ text, callback_data: data });
const clip = (s: string, n = 36) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export const kindKb = (): Keyboard => [
  [btn("Bir martalik", "k:oneoff"), btn("Maqsad", "k:goal")],
  [btn("Odat", "k:habit"), btn("O'rganish", "k:learn")],
];

export const quadrantKb = (): Keyboard => [
  [btn(QUADRANT_LABEL[1], "q:1")],
  [btn(QUADRANT_LABEL[2], "q:2")],
  [btn(QUADRANT_LABEL[3], "q:3")],
  [btn(QUADRANT_LABEL[4], "q:4")],
];

export const deadlineKb = (): Keyboard => [
  [btn("Bugun", "d:today"), btn("Ertaga", "d:tomorrow")],
  [btn("7 kun ichida", "d:week"), btn("Sanasiz", "d:none")],
  [btn("Sana yozaman", "d:custom")],
];

export const startKb = (): Keyboard => [
  [btn("1 soatdan keyin", "s:1h"), btn("Bugun 18:00", "s:eve")],
  [btn("Ertaga 06:00", "s:morning"), btn("Vaqt yozaman", "s:custom")],
  [btn("Rejada chiqsin", "s:none")],
];

export function listKb(open: Task[]): Keyboard {
  return sortOpen(open).map((t, i) => [btn(`${i + 1}. ${clip(t.title)}`, `t:${t.id}`)]);
}

export const cardKb = (t: Task): Keyboard => [
  [btn("✅ Bajarildi", `dn:${t.id}`), btn("🗑 O'chirish", `rm:${t.id}`)],
  [btn("⬆️", `up:${t.id}`), btn("⬇️", `dw:${t.id}`)],
  [btn("⬅️ Ro'yxat", "ls")],
];

export const confirmDeleteKb = (id: string): Keyboard => [
  [btn("Ha, o'chir", `rmy:${id}`), btn("Yo'q", `t:${id}`)],
];

export function planKb(plan: Task[]): Keyboard {
  return plan.map((t) => [btn(`✅ ${clip(t.title, 24)}`, `dn:${t.id}:p`), btn("⏭", `sk:${t.id}:p`)]);
}

export const reminderKb = (id: string): Keyboard => [
  [btn("▶️ Boshladim", `go:${id}`), btn("✅ Vazifa tayyor", `dn:${id}`)],
  [btn("⏭ Keyinroq", `sk:${id}`)],
];
