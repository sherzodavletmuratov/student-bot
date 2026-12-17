import { useMemo, useState } from "react";
import { QUADRANT, type Task } from "./types.ts";
import { addDays, niceDate, ymd } from "./parse.ts";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const DOW = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const WD = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const parseDay = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd); };

export default function CalendarView({ tasks, onOpen, onToggle, onPatch, onAdd, onMenu }: {
  tasks: Task[]; onOpen: (id: string) => void; onToggle: (t: Task) => void;
  onPatch: (id: string, p: Partial<Task>) => void; onAdd: (raw: string, day: string) => void; onMenu: () => void;
}) {
  const now = new Date();
  const today = ymd(now);
  const [month, setMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [day, setDay] = useState(today);
  const [v, setV] = useState("");
  const [over, setOver] = useState<string | null>(null);

  const start = addDays(month, -((month.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    tasks.forEach((t) => { if (t.due_on) m.set(t.due_on, [...(m.get(t.due_on) ?? []), t]); });
    m.forEach((arr) => arr.sort((a, b) => (a.due_time ?? "99").localeCompare(b.due_time ?? "99")));
    return m;
  }, [tasks]);
  const dayTasks = byDay.get(day) ?? [];
  const dd = parseDay(day);
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div className="cal">
      <div className="cal-main">
        <header className="vh">
          <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
          <div className="htext"><h1>{MONTHS[month.getMonth()]} {month.getFullYear()}</h1></div>
          <div className="hact">
            <button aria-label="Oldingi oy" onClick={() => shift(-1)}>‹</button>
            <button onClick={() => { setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setDay(today); }}>Bugun</button>
            <button aria-label="Keyingi oy" onClick={() => shift(1)}>›</button>
          </div>
        </header>
        <div className="cal-grid">
          {DOW.map((d) => <div key={d} className="cal-dow">{d}</div>)}
          {cells.map((d) => {
            const s = ymd(d);
            const list = byDay.get(s) ?? [];
            const cls = ["cal-cell", d.getMonth() !== month.getMonth() ? "out" : "", s === today ? "today" : "", s === day ? "sel" : "", over === s ? "over" : ""].join(" ");
            return (
              <div key={s} className={cls} onClick={() => setDay(s)}
                onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver((o) => (o === s ? null : o))}
                onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) onPatch(id, { due_on: s }); }}>
                <button className="cal-num" onClick={() => setDay(s)}>{d.getDate()}</button>
                {list.slice(0, 3).map((t) => (
                  <button key={t.id} className="cal-chip" draggable style={{ ["--c" as string]: QUADRANT[t.quadrant].color }} title={t.title}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; }}
                    onClick={(e) => { e.stopPropagation(); setDay(s); onOpen(t.id); }}>{t.due_time ? t.due_time.slice(0, 5) + " " : ""}{t.title}</button>
                ))}
                {list.length > 3 && <span className="cal-more">+{list.length - 3}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <aside className="cal-day">
        <h2>{WD[dd.getDay()]}, {dd.getDate()} {MONTHS[dd.getMonth()].toLowerCase()}</h2>
        <input className="mx-add" value={v} placeholder="+ Shu kunga qo'shish" aria-label="Shu kunga vazifa qo'shish" onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { onAdd(v, day); setV(""); } }} />
        {dayTasks.length === 0 && <div className="empty sm">Bu kunda vazifa yo'q.</div>}
        {dayTasks.map((t) => (
          <div key={t.id} className="row" onClick={() => onOpen(t.id)}>
            <button className="check" aria-label="Bajarildi" style={{ borderColor: QUADRANT[t.quadrant].color }} onClick={(e) => { e.stopPropagation(); onToggle(t); }} />
            <div className="row-body"><div className="row-title">{t.title}</div>
              {t.due_time && <div className="row-meta"><span>{niceDate(t.due_on, t.due_time)}</span></div>}</div>
          </div>
        ))}
      </aside>
    </div>
  );
}
