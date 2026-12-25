import { supabase } from "./supabase.ts";

const TABLES = ["lists", "tasks", "subtasks", "countdowns", "habits", "habit_logs", "focus_records"] as const;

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

const CONFLICT: Record<string, string> = { habit_logs: "habit_id,day" };

export type BackupFile = { app: string; exported_at: string; tables: Record<string, Record<string, unknown>[]> };

/** Parses and checks a backup file. Throws a readable message if it is not a Vazifam backup. */
export function parseBackup(text: string): BackupFile {
  let d: BackupFile;
  try { d = JSON.parse(text); } catch { throw new Error("Bu JSON fayl emas"); }
  if (d?.app !== "vazifam" || typeof d.tables !== "object" || !d.tables) throw new Error("Bu Vazifam zaxira fayli emas");
  for (const t of TABLES) if (d.tables[t] !== undefined && !Array.isArray(d.tables[t])) throw new Error(`Faylda ${t} buzilgan`);
  return d;
}

/**
 * Puts every row of the backup back (upsert by primary key): deleted rows come back,
 * edited rows return to the saved state, rows created after the backup are left alone.
 */
export async function restoreBackup(d: BackupFile): Promise<Record<string, number>> {
  const done: Record<string, number> = {};
  for (const t of TABLES) {
    const rows = d.tables[t] ?? [];
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from(t).upsert(rows.slice(i, i + 200), { onConflict: CONFLICT[t] ?? "id" });
      if (error) throw new Error(`${t}: ${error.message}`);
    }
    done[t] = rows.length;
  }
  return done;
}
