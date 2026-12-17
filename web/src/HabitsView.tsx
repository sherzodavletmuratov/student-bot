import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase.ts";
import { addDays, ymd } from "./parse.ts";
import type { Habit, HabitLog } from "./types.ts";

const DOW = ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"];
const COLORS = ["#0F766E", "#4C6EF5", "#E08A1E", "#D64545", "#8E5BD9", "#2E8B57"];

export default function HabitsView({ userId, onMenu }: { userId: number; onMenu: () => void }) {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const now = new Date();
  const today = ymd(now);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(now, i - 6)), [today]); // eslint-disable-line

  const load = useCallback(async () => {
    const since = ymd(addDays(new Date(), -120));
    const [h, l] = await Promise.all([
      supabase.from("habits").select("id,name,color").order("created_at"),
      supabase.from("habit_logs").select("habit_id,day").gte("day", since),
    ]);
    if (h.error) setErr(h.error.message); else { setErr(""); setHabits(h.data as Habit[]); }
    if (l.data) setLogs(new Set((l.data as HabitLog[]).map((x) => `${x.habit_id}|${x.day}`)));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function addHabit() {
    const n = name.trim().slice(0, 80);
    setName("");
    if (!n) return;
    const { error } = await supabase.from("habits").insert({ user_id: userId, name: n, color: COLORS[habits.length % COLORS.length] });
    if (error) setErr(error.message); else load();
  }
  async function toggle(h: Habit, day: string) {
    const key = `${h.id}|${day}`;
    const on = logs.has(key);
    setLogs((s) => { const n = new Set(s); if (on) n.delete(key); else n.add(key); return n; });
    const { error } = on
      ? await supabase.from("habit_logs").delete().eq("habit_id", h.id).eq("day", day)
      : await supabase.from("habit_logs").insert({ habit_id: h.id, user_id: userId, day });
    if (error) { setErr(error.message); load(); }
  }
  async function remove(h: Habit) {
    if (!confirm(`"${h.name}" odati o'chirilsinmi? Barcha belgilar ham o'chadi.`)) return;
    const { error } = await supabase.from("habits").delete().eq("id", h.id);
    if (error) setErr(error.message); else load();
  }
  const streak = (h: Habit) => {
    let d = new Date();
    if (!logs.has(`${h.id}|${ymd(d)}`)) d = addDays(d, -1);
    let n = 0;
    while (logs.has(`${h.id}|${ymd(d)}`)) { n++; d = addDays(d, -1); }
    return n;
  };
  const rate = (h: Habit) => {
    let n = 0;
    for (let i = 0; i < 30; i++) if (logs.has(`${h.id}|${ymd(addDays(now, -i))}`)) n++;
    return Math.round((n / 30) * 100);
  };

  return (
    <div className="hb">
      <header className="vh">
        <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
        <div className="htext"><h1>Odatlar</h1><div className="sub">Har kuni belgilab boring</div></div>
      </header>
      <input className="mx-add hb-add" value={name} placeholder="+ Yangi odat (masalan: 20 ta ingliz so'zi)" aria-label="Yangi odat"
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addHabit()} />
      {err && <div className="err bar">{err}</div>}
      {habits.length > 0 && (
        <div className="hb-row hb-head">
          <span />
          {days.map((d) => <span key={ymd(d)} className={ymd(d) === today ? "tdy" : ""}>{DOW[d.getDay()]}<b>{d.getDate()}</b></span>)}
        </div>
      )}
      {habits.map((h) => (
        <div key={h.id} className="hb-row hb-item">
          <div className="hb-name">
            <i style={{ background: h.color }} />
            <div><div className="hb-title">{h.name}</div>
              <div className="hb-sub">Ketma-ket: {streak(h)} kun · 30 kunda {rate(h)}%</div></div>
            <button className="sdel" aria-label={`${h.name} odatini o'chirish`} onClick={() => remove(h)}>×</button>
          </div>
          {days.map((d) => {
            const s = ymd(d);
            const on = logs.has(`${h.id}|${s}`);
            return <button key={s} className={"hb-c" + (on ? " on" : "")} style={on ? { background: h.color, borderColor: h.color } : {}}
              aria-label={`${h.name}, ${s}: ${on ? "bajarilgan" : "bajarilmagan"}`} aria-pressed={on} onClick={() => toggle(h, s)}>{on ? "✓" : ""}</button>;
          })}
        </div>
      ))}
      {habits.length === 0 && <div className="empty">Hali odat yo'q. Yuqoridan birinchisini qo'shing.</div>}
    </div>
  );
}
