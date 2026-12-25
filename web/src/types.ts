export type Task = {
  id: string; user_id: number; title: string; kind: string; quadrant: 1 | 2 | 3 | 4;
  done: boolean; done_at: string | null; due_on: string | null; due_time: string | null;
  notes: string | null; tags: string[]; list_id: string | null; created_at: string; rank: number; inbox?: boolean; images?: string[];
};
export type ListRow = { id: string; name: string; color: string; position: number };

// Display numbers follow TickTick's matrix order (1 urgent+important, 2 important, 3 urgent, 4 neither).
// The database/bot numbering stays unchanged: key = tasks.quadrant.
export const QUADRANT: Record<number, { color: string; n: number; name: string; label: string }> = {
  1: { color: "#D64545", n: 1, name: "ВАЖНЫЕ СРОЧНЫЕ", label: "1 · ВАЖНЫЕ СРОЧНЫЕ" },
  3: { color: "#E5A12B", n: 2, name: "ВАЖНЫЕ НЕСРОЧНЫЕ", label: "2 · ВАЖНЫЕ НЕСРОЧНЫЕ" },
  2: { color: "#4C6EF5", n: 3, name: "НЕВАЖНЫЕ СРОЧНЫЕ", label: "3 · НЕВАЖНЫЕ СРОЧНЫЕ" },
  4: { color: "#8A93A0", n: 4, name: "НЕВАЖНЫЕ НЕСРОЧНЫЕ", label: "4 · НЕВАЖНЫЕ НЕСРОЧНЫЕ" },
};
export const QUADRANT_ORDER = [1, 3, 2, 4] as const;
export const KIND_LABEL: Record<string, string> = {
  oneoff: "📌 Bir martalik", goal: "🎯 Maqsad", explore: "🔬 Izlanish", habit: "🔁 Odat", learn: "📚 O'rganish",
};
export type Sub = { id: string; task_id: string; title: string; done: boolean; position: number; due_on?: string | null; due_time?: string | null; kind?: "todo" | "p" | "h" | "ul" | "ol" | "tg"; lvl?: number };
export type Habit = { id: string; name: string; color: string };
export type HabitLog = { habit_id: string; day: string };

export const KIND_OPTIONS: [string, string][] = [["oneoff", "📌 Bir martalik"], ["goal", "🎯 Maqsad"], ["explore", "🔬 Izlanish"]];
export type Countdown = {
  id: string; title: string; kind: "holiday" | "trial" | "exam" | "project" | "goal" | "task" | "other";
  target_on: string; repeat_yearly: boolean; task_id: string | null; created_at: string;
};
