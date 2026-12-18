import { useState } from "react";
import { QUADRANT, QUADRANT_ORDER, type ListRow, type Task } from "./types.ts";
import { addDays, shortDate, ymd } from "./parse.ts";

const GROUPS = [["late", "Kechikkan"], ["today", "Bugun"], ["week", "Keyingi 7 kun"], ["later", "Keyinroq"], ["none", "Sanasiz"]] as const;
type G = (typeof GROUPS)[number][0];

export default function MatrixView({ tasks, lists, onOpen, onToggle, onPatch, onAdd, onMenu, onCtx }: {
  tasks: Task[]; lists: ListRow[]; onOpen: (id: string) => void; onToggle: (t: Task) => void;
  onPatch: (id: string, p: Partial<Task>) => void; onAdd: (raw: string, q: 1 | 2 | 3 | 4) => void; onMenu: () => void;
  onCtx: (t: Task, x: number, y: number) => void;
}) {
  const [over, setOver] = useState<number | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const now = new Date();
  const today = ymd(now);
  const weekEnd = ymd(addDays(now, 7));
  const gOf = (t: Task): G => !t.due_on ? "none" : t.due_on < today ? "late" : t.due_on === today ? "today" : t.due_on <= weekEnd ? "week" : "later";
  const cmp = (a: Task, b: Task) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || (a.due_time ?? "").localeCompare(b.due_time ?? "") || a.created_at.localeCompare(b.created_at);
  const fold = (k: string) => setFolded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <div className="mx">
      <header className="vh">
        <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
        <div className="htext"><h1>Matritsa</h1></div>
      </header>
      <div className="mx-grid">
        {QUADRANT_ORDER.map((q) => {
          const list = tasks.filter((t) => t.quadrant === q).sort(cmp);
          const c = QUADRANT[q].color;
          return (
            <section key={q} className={"mx-q" + (over === q ? " over" : "")}
              onDragOver={(e) => { e.preventDefault(); setOver(q); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((v) => (v === q ? null : v)); }}
              onDrop={(e) => { e.preventDefault(); setOver(null); setDrag(null); const id = e.dataTransfer.getData("text/plain"); if (id) onPatch(id, { quadrant: q }); }}>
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
                          <div key={t.id} className={"mx-row" + (drag === t.id ? " dragging" : "")} draggable
                            onClick={() => onOpen(t.id)} onContextMenu={(e) => { e.preventDefault(); onCtx(t, e.clientX, e.clientY); }}
                            onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; setDrag(t.id); }}
                            onDragEnd={() => { setDrag(null); setOver(null); }}>
                            <button className="check" aria-label="Bajarildi" style={{ borderColor: c }} onClick={(e) => { e.stopPropagation(); onToggle(t); }} />
                            <span className="mx-t">{t.title}</span>
                            <span className="mx-r">
                              <span className="lchip">{l && <i className="dot" style={{ background: l.color }} />}{l?.name ?? "Inbox"}</span>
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
    </div>
  );
}

function MxAdd({ onAdd, onClose }: { onAdd: (raw: string) => void; onClose: () => void }) {
  const [v, setV] = useState("");
  return <input className="mx-add" autoFocus value={v} placeholder="Vazifa nomi, Enter" aria-label="Shu kvadrantga vazifa qo'shish"
    onChange={(e) => setV(e.target.value)} onBlur={() => !v.trim() && onClose()}
    onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { onAdd(v); setV(""); } else if (e.key === "Escape") onClose(); }} />;
}
