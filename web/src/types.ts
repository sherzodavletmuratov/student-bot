export type Task = {
  id: string; user_id: number; title: string; kind: string; quadrant: 1 | 2 | 3 | 4;
  done: boolean; done_at: string | null; due_on: string | null; due_time: string | null;
  notes: string | null; tags: string[]; list_id: string | null; created_at: string; rank: number;
};
export type ListRow = { id: string; name: string; color: string; position: number };

export const QUADRANT: Record<number, { color: string; label: string }> = {
  1: { color: "#D64545", label: "1 · ВАЖНЫЕ СРОЧНЫЕ" },
  2: { color: "#E08A1E", label: "2 · НЕВАЖНЫЕ СРОЧНЫЕ" },
  3: { color: "#C9971C", label: "3 · ВАЖНЫЕ НЕСРОЧНЫЕ" },
  4: { color: "#8A93A0", label: "4 · НЕВАЖНЫЕ НЕСРОЧНЫЕ" },
};
export const KIND_LABEL: Record<string, string> = {
  oneoff: "📌 Bir martalik", goal: "🎯 Maqsad", explore: "🔬 Izlanish", habit: "🔁 Odat", learn: "📚 O'rganish",
};
export type Sub = { id: string; task_id: string; title: string; done: boolean; position: number };
export type Habit = { id: string; name: string; color: string };
export type HabitLog = { habit_id: string; day: string };
