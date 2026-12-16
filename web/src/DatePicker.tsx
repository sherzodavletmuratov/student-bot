import { useEffect, useRef, useState } from "react";
import { addDays, pad, ymd } from "./parse.ts";

const MONTHS = ["Yanvar","Fevral","Mart","Aprel","May","Iyun","Iyul","Avgust","Sentyabr","Oktyabr","Noyabr","Dekabr"];
const DOW = ["Du","Se","Ch","Pa","Ju","Sh","Ya"];

const parseYmd = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export default function DatePicker({ dueOn, dueTime, onApply, onClose }: {
  dueOn: string | null; dueTime: string | null;
  onApply: (d: string | null, t: string | null) => void; onClose: () => void;
}) {
  const now = new Date();
  const [sel, setSel] = useState<string | null>(dueOn);
  const [time, setTime] = useState<string>(dueTime?.slice(0, 5) ?? "");
  const base = dueOn ? parseYmd(dueOn) : now;
  const [month, setMonth] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const today = ymd(now);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const start = addDays(first, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));

  const pick = (d: Date) => { setSel(ymd(d)); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const timeOk = time === "" || validTime(time);

  function apply() {
    if (!timeOk) return;
    const d = sel ?? (time ? today : null);
    onApply(d, d && time ? time : null);
    onClose();
  }

  return (
    <div className="dp-scrim" onClick={onClose}>
      <div className="dp" ref={box} role="dialog" aria-label="Sana va vaqt" onClick={(e) => e.stopPropagation()}>
        <div className="dp-quick">
          <button title="Bugun" className={sel === today ? "on" : ""} onClick={() => pick(now)}><b>Bugun</b></button>
          <button title="Ertaga" className={sel === ymd(addDays(now, 1)) ? "on" : ""} onClick={() => pick(addDays(now, 1))}><b>Ertaga</b></button>
                    <button title="7 kundan keyin" onClick={() => pick(addDays(now, 7))}><b>+7 kun</b></button>
          <button title="31 kundan keyin" onClick={() => pick(addDays(now, 31))}><b>+31 kun</b></button>
        </div>
        <div className="dp-head">
          <span>{MONTHS[month.getMonth()]} {month.getFullYear()}</span>
          <div>
            <button aria-label="Oldingi oy" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button>
            <button aria-label="Bugungi oy" className="dot" onClick={() => setMonth(new Date(now.getFullYear(), now.getMonth(), 1))}>●</button>
            <button aria-label="Keyingi oy" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button>
          </div>
        </div>
        <div className="dp-grid">
          {DOW.map((d) => <span key={d} className="dow">{d}</span>)}
          {cells.map((d) => {
            const s = ymd(d);
            const cls = ["day", d.getMonth() !== month.getMonth() ? "out" : "", s === today ? "today" : "", s === sel ? "sel" : ""].join(" ");
            return <button key={s} className={cls} onClick={() => pick(d)}>{d.getDate()}</button>;
          })}
        </div>
        <label className="dp-time">
          <span>Vaqt</span>
          <input value={time} inputMode="numeric" placeholder="18:00" maxLength={5} aria-invalid={!timeOk}
            onChange={(e) => {
              let v = e.target.value.replace(/[^\d:]/g, "");
              if (/^\d{2}$/.test(v) && time.length < v.length) v += ":";
              setTime(v);
            }} />
          {["09:00", "12:00", "18:00", "21:00"].map((t) => <button key={t} type="button" className={"tq" + (time === t ? " on" : "")} onClick={() => setTime(t)}>{t}</button>)}
        </label>
        {!timeOk && <div className="err">Vaqtni 18:00 shaklida yozing</div>}
        <div className="dp-foot">
          <button onClick={() => { onApply(null, null); onClose(); }}>Tozalash</button>
          <button className="primary" onClick={apply} disabled={!timeOk}>OK</button>
        </div>
      </div>
    </div>
  );
}
export { pad };
