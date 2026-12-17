import { useState } from "react";
import { QUADRANT, type Task } from "./types.ts";
import { niceDate, ymd } from "./parse.ts";

const ORDER: (1 | 2 | 3 | 4)[] = [1, 3, 2, 4]; // top row: important; left column: urgent

export default function MatrixView({ tasks, onOpen, onToggle, onPatch, onAdd, onMenu }: {
  tasks: Task[]; onOpen: (id: string) => void; onToggle: (t: Task) => void;
  onPatch: (id: string, p: Partial<Task>) => void; onAdd: (raw: string, q: 1 | 2 | 3 | 4) => void; onMenu: () => void;
}) {
  const [over, setOver] = useState<number | null>(null);
  const today = ymd(new Date());
  return (
    <div className="mx">
      <header className="vh">
        <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
        <div className="htext"><h1>Matritsa</h1><div className="sub">Vazifani sudrab kvadrantlar orasida o'tkazing</div></div>
      </header>
      <div className="mx-grid">
        {ORDER.map((q) => {
          const list = tasks.filter((t) => t.quadrant === q);
          const c = QUADRANT[q].color;
          return (
            <section key={q} className={"mx-q" + (over === q ? " over" : "")} style={{ borderTopColor: c }}
              onDragOver={(e) => { e.preventDefault(); setOver(q); }} onDragLeave={() => setOver((v) => (v === q ? null : v))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) onPatch(id, { quadrant: q }); }}>
              <div className="mx-h" style={{ color: c }}><i style={{ background: c }} />{QUADRANT[q].label}<span>{list.length}</span></div>
              <div className="mx-list">
                {list.map((t) => (
                  <div key={t.id} className="mx-card" draggable onClick={() => onOpen(t.id)}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; }}>
                    <button className="check" aria-label="Bajarildi" style={{ borderColor: c }} onClick={(e) => { e.stopPropagation(); onToggle(t); }} />
                    <div className="row-body">
                      <div className="row-title">{t.title}</div>
                      {t.due_on && <div className="row-meta"><span className={t.due_on < today ? "late" : ""}>{niceDate(t.due_on, t.due_time)}</span></div>}
                    </div>
                  </div>
                ))}
                {list.length === 0 && <div className="mx-empty">Bo'sh</div>}
              </div>
              <MxAdd onAdd={(raw) => onAdd(raw, q)} />
            </section>
          );
        })}
      </div>
    </div>
  );
}

function MxAdd({ onAdd }: { onAdd: (raw: string) => void }) {
  const [v, setV] = useState("");
  return <input className="mx-add" value={v} placeholder="+ Qo'shish" aria-label="Shu kvadrantga vazifa qo'shish"
    onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { onAdd(v); setV(""); } }} />;
}
