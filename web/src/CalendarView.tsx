import { useMemo, useRef, useState } from "react";
import { QUADRANT, type Sub, type Task } from "./types.ts";
import { addDays, niceDate, ymd } from "./parse.ts";

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const DOW = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const WD = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const parseDay = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd); };

type Item = { kind: "t"; id: string; title: string; time: string | null; q: 1 | 2 | 3 | 4; task: Task } | { kind: "s"; id: string; title: string; time: string | null; q: 1 | 2 | 3 | 4; sub: Sub; parent: Task };

export default function CalendarView({ tasks, subs, onPatchSub, onOpen, onToggle, onPatch, onAdd, onMenu }: {
  tasks: Task[]; subs: Sub[]; onPatchSub: (id: string, p: Partial<Sub>) => void; onOpen: (id: string) => void; onToggle: (t: Task) => void;
  onPatch: (id: string, p: Partial<Task>) => void; onAdd: (raw: string, day: string) => void; onMenu: () => void;
}) {
  const now = new Date();
  const today = ymd(now);
  const [month, setMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [day, setDay] = useState(today);
  const [v, setV] = useState("");
  const [over, setOver] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string } | null>(null);
  const justDragged = useRef(false);

  // Pointer-based drag: hold a chip, move it onto another day, release to reschedule.
  const dayAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-day]") as HTMLElement | null)?.dataset.day ?? null;
  function startDrag(e: React.PointerEvent, it: Item) {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const sx = e.clientX, sy = e.clientY;
    let started = false;
    const move = (ev: PointerEvent) => {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        started = true; document.body.classList.add("dragging-task");
      }
      setGhost({ x: ev.clientX + 10, y: ev.clientY + 6, text: it.title });
      setOver(dayAt(ev.clientX, ev.clientY));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      if (!started) return;
      justDragged.current = true; setTimeout(() => { justDragged.current = false; }, 60);
      const d = ev.type === "pointerup" ? dayAt(ev.clientX, ev.clientY) : null;
      const cur = it.kind === "t" ? it.task.due_on : it.sub.due_on;
      if (d && d !== cur) { if (it.kind === "t") onPatch(it.id, { due_on: d }); else onPatchSub(it.id, { due_on: d }); }
      setOver(null); setGhost(null); document.body.classList.remove("dragging-task");
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }

  const start = addDays(month, -((month.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    const put = (d: string, it: Item) => m.set(d, [...(m.get(d) ?? []), it]);
    tasks.forEach((t) => { if (t.due_on) put(t.due_on, { kind: "t", id: t.id, title: t.title, time: t.due_time, q: t.quadrant, task: t }); });
    subs.forEach((x) => {
      const p = tasks.find((t) => t.id === x.task_id);
      if (x.due_on && !x.done && p) put(x.due_on, { kind: "s", id: x.id, title: x.title, time: x.due_time ?? null, q: p.quadrant, sub: x, parent: p });
    });
    m.forEach((arr) => arr.sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99")));
    return m;
  }, [tasks, subs]);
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
              <div key={s} data-day={s} className={cls} onClick={() => setDay(s)}>
                <button className="cal-num" onClick={() => setDay(s)}>{d.getDate()}</button>
                {list.slice(0, 3).map((it) => (
                  <button key={it.kind + it.id} className={"cal-chip" + (it.kind === "s" ? " sub" : "")} style={{ ["--c" as string]: QUADRANT[it.q].color }} title={it.kind === "s" ? `${it.title} ↳ ${it.parent.title}` : it.title}
                    onPointerDown={(e) => startDrag(e, it)}
                    onClick={(e) => { e.stopPropagation(); if (justDragged.current) return; setDay(s); onOpen(it.kind === "t" ? it.id : it.parent.id); }}>{it.time ? it.time.slice(0, 5) + " " : ""}{it.kind === "s" ? "↳ " : ""}{it.title}</button>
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
        {dayTasks.map((it) => it.kind === "t" ? (
          <div key={"t" + it.id} className="row" onClick={() => onOpen(it.id)}>
            <button className="check" aria-label="Bajarildi" style={{ borderColor: QUADRANT[it.q].color }} onClick={(e) => { e.stopPropagation(); onToggle(it.task); }} />
            <div className="row-body"><div className="row-title">{it.title}</div>
              {it.time && <div className="row-meta"><span>{niceDate(it.task.due_on, it.time)}</span></div>}</div>
          </div>
        ) : (
          <div key={"s" + it.id} className="row subrow" onClick={() => onOpen(it.parent.id)}>
            <button className="check" aria-label="Bajarildi" style={{ borderColor: QUADRANT[it.q].color }} onClick={(e) => { e.stopPropagation(); onPatchSub(it.id, { done: true }); }} />
            <div className="row-body"><div className="row-title">{it.title}</div>
              <div className="row-meta"><span>↳ {it.parent.kind === "goal" ? "🎯 " : ""}{it.parent.title}{it.time ? " · " + it.time.slice(0, 5) : ""}</span></div></div>
          </div>
        ))}
      </aside>
      {ghost && <div className="cal-ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.text}</div>}
    </div>
  );
}
