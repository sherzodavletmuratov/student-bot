import { supabase } from "./supabase.ts";

const TABLES = ["lists", "tasks", "subtasks", "habits", "habit_logs", "focus_records"] as const;

async function all(table: string) {
  const rows: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/** Downloads every table as one JSON file. Returns the row counts. */
export async function downloadBackup(): Promise<Record<string, number>> {
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) out[t] = await all(t);
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify({ app: "vazifam", exported_at: new Date().toISOString(), tables: out }, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `vazifam-zaxira-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return Object.fromEntries(TABLES.map((t) => [t, out[t].length]));
}
