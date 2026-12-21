import { useRef, useState } from "react";
import { QUADRANT, QUADRANT_ORDER, type ListRow, type Task } from "./types.ts";
import { addDays, shortDate, ymd } from "./parse.ts";

const GROUPS = [["late", "Kechikkan"], ["today", "Bugun"], ["week", "Keyingi 7 kun"], ["later", "Keyinroq"], ["none", "Sanasiz"]] as const;
type G = (typeof GROUPS)[number][0];

export default function MatrixView({ search, tasks, lists, onOpen, onToggle, onPatch, onAdd, onMenu, onCtx }: {
  search?: React.ReactNode; tasks: Task[]; lists: ListRow[]; onOpen: (id: string) => void; onToggle: (t: Task) => void;
  onPatch: (id: string, p: Partial<Task>) => void; onAdd: (raw: string, q: 1 | 2 | 3 | 4) => void; onMenu: () => void;
  onCtx: (t: Task, x: number, y: number) => void;
}) {
  const [over, setOver] = useState<number | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ t: Task; x: number; y: number; w: number } | null>(null);
  const dragRef = useRef<{ t: Task; sx: number; sy: number; started: boolean; dx: number; dy: number; w: number } | null>(null);
  const justDragged = useRef(false);
  const [adding, setAdding] = useState<number | null>(null);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const now = new Date();
  const today = ymd(now);
  const weekEnd = ymd(addDays(now, 7));
  const gOf = (t: Task): G => !t.due_on ? "none" : t.due_on < today ? "late" : t.due_on === today ? "today" : t.due_on <= weekEnd ? "week" : "later";
  const cmp = (a: Task, b: Task) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || (a.due_time ?? "").localeCompare(b.due_time ?? "") || a.created_at.localeCompare(b.created_at);
  const fold = (k: string) => setFolded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const quadAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest("[data-q]") as HTMLElement | null;
    return el ? (Number(el.dataset.q) as 1 | 2 | 3 | 4) : null;
  };
  function onRowDown(e: React.PointerEvent<HTMLDivElement>, t: Task) {
    if (e.button !== 0 || e.pointerType === "touch" || (e.target as HTMLElement).closest("button")) return;
    const r = e.currentTarget.getBoundingClientRect();
    dragRef.current = { t, sx: e.clientX, sy: e.clientY, started: false, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.started) {
        if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 6) return;
        d.started = true; setDrag(d.t.id); document.body.classList.add("dragging-task");
      }
      setGhost({ t: d.t, x: ev.clientX - d.dx, y: ev.clientY - d.dy, w: d.w });
      setOver(quadAt(ev.clientX, ev.clientY));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      const d = dragRef.current; dragRef.current = null;
      if (d?.started) {
        justDragged.current = true; setTimeout(() => { justDragged.current = false; }, 60);
        const q = ev.type === "pointerup" ? quadAt(ev.clientX, ev.clientY) : null;
        if (q && q !== d.t.quadrant) onPatch(d.t.id, { quadrant: q });
        setDrag(null); setOver(null); setGhost(null); document.body.classList.remove("dragging-task");
      }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }

  return (
    <div className="mx">
      <header className="vh">
        <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
        <div className="htext"><h1>Matritsa</h1></div>
        {search}
      </header>
      <div className="mx-grid">
        {QUADRANT_ORDER.map((q) => {
          const list = tasks.filter((t) => t.quadrant === q).sort(cmp);
          const c = QUADRANT[q].color;
          return (
            <section key={q} data-q={q} className={"mx-q" + (over === q ? " over" : "")}>
              <div className="mx-h" style={{ color: c }}>
                <b className="mx-n" style={{ background: c }}>{QUADRANT[q].n}</b>{QUADRANT[q].name}<span className="mx-c">{list.length}</span>
                <button className="mx-plus" aria-label={`${QUADRANT[q].name}: vazifa qo'shish`} onClick={() => setAdding(q)}>+</button>
              </div>
              {adding === q && <MxAdd onAdd={(raw) => onAdd(raw, q)} onClose={() => setAdding(null)} />}
              <div className="mx-list">
                {list.length === 0 && <div className="mx-empty">Vazifa yo'q</div>}
                {GROUPS.map(([g, label]) => {
                  const items = list.filter((t) => gOf(t) === g);
                  if (!items.length) return null;
                  const key = `${q}-${g}`;
                  const shut = folded.has(key);
                  return (
                    <div key={g}>
                      <button className={"grp mx-g" + (g === "late" ? " late" : "")} aria-expanded={!shut} onClick={() => fold(key)}>
                        <span className={"chev" + (shut ? " shut" : "")}>⌄</span>{label}<span>{items.length}</span>
                      </button>
                      {!shut && items.map((t) => {
                        const l = lists.find((x) => x.id === t.list_id);
                        return (
                          <div key={t.id} className={"mx-row" + (drag === t.id ? " dragging" : "")}
                            onPointerDown={(e) => onRowDown(e, t)}
                            onClick={() => { if (!justDragged.current) onOpen(t.id); }} onContextMenu={(e) => { e.preventDefault(); onCtx(t, e.clientX, e.clientY); }}>
                            <button className="check" aria-label="Bajarildi" style={{ borderColor: c }} onClick={(e) => { e.stopPropagation(); onToggle(t); }} />
                            <span className="mx-t">{t.title}</span>
                            <span className="mx-r">
                              {l && <span className="lchip"><i className="dot" style={{ background: l.color }} />{l.name}</span>}
                              {t.due_on && <span className={"row-date" + (t.due_on < today ? " late" : t.due_on === today ? " tdy" : "")}>{shortDate(t.due_on, t.due_time)}</span>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {ghost && (
        <div className="mx-ghost" style={{ left: ghost.x, top: ghost.y, width: ghost.w }}>
          <span className="check" style={{ borderColor: QUADRANT[ghost.t.quadrant].color }} /><span className="mx-t">{ghost.t.title}</span>
        </div>
      )}
    </div>
  );
}

function MxAdd({ onAdd, onClose }: { onAdd: (raw: string) => void; onClose: () => void }) {
  const [v, setV] = useState("");
  return <input className="mx-add" autoFocus value={v} placeholder="Vazifa nomi, Enter" aria-label="Shu kvadrantga vazifa qo'shish"
    onChange={(e) => setV(e.target.value)} onBlur={() => !v.trim() && onClose()}
    onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { onAdd(v); setV(""); } else if (e.key === "Escape") onClose(); }} />;
}
