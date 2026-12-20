import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase.ts";
import { addDays, pad, ymd } from "./parse.ts";
import { QUADRANT, type Task } from "./types.ts";
import { Icon } from "./Icons.tsx";

type Kind = "pomo" | "stopwatch";
type Rec = { id: string; kind: Kind; started_at: string; ended_at: string; seconds: number; task_id: string | null; task_title: string | null; note: string | null };
type Run = { kind: Kind; planned: number; startMs: number; pausedMs: number; pauseAt: number | null; taskId: string | null; taskTitle: string | null };

const RUN_KEY = "vazifam.focus.run";
const MIN_KEY = "vazifam.focus.minutes";
const DURATIONS = [15, 25, 45, 60];
const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | null) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
const mmss = (s: number) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
const hm = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
const clock = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const DOW = ["Yak", "Du", "Se", "Ch", "Pa", "Ju", "Sh"];

function beep() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.15, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.22);
    });
  } catch { /* sound is optional */ }
}

export default function FocusView({ userId, tasks, onMenu }: { userId: number; tasks: Task[]; onMenu: () => void }) {
  const [kind, setKind] = useState<Kind>("pomo");
  const [minutes, setMinutes] = useState(() => { const n = Number(store.get(MIN_KEY)); return DURATIONS.includes(n) ? n : 25; });
  const [run, setRun] = useState<Run | null>(() => { try { const r = JSON.parse(store.get(RUN_KEY) ?? "null"); return r && typeof r.startMs === "number" ? (r as Run) : null; } catch { return null; } });
  const [now, setNow] = useState(Date.now());
  const [note, setNote] = useState("");
  const [pick, setPick] = useState<{ id: string; title: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState("");
  const [recs, setRecs] = useState<Rec[]>([]);
  const [menu, setMenu] = useState(false);
  const [stats, setStats] = useState(false);
  const [err, setErr] = useState("");
  const finishing = useRef(false);

  const load = useCallback(async () => {
    const since = addDays(new Date(), -400).toISOString();
    const { data, error } = await supabase.from("focus_records").select("id,kind,started_at,ended_at,seconds,task_id,task_title,note").gte("started_at", since).order("started_at", { ascending: false }).limit(2000);
    if (error) setErr(error.message); else { setErr(""); setRecs(data as Rec[]); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(id); }, []);

  const activeKind = run ? run.kind : kind;
  const elapsed = run ? Math.max(0, Math.floor(((run.pauseAt ?? now) - run.startMs - run.pausedMs) / 1000)) : 0;
  const planned = run ? run.planned : minutes * 60;
  const shown = activeKind === "pomo" ? Math.max(0, planned - elapsed) : elapsed;

  const finish = useCallback(async (auto: boolean) => {
    if (!run || finishing.current) return;
    finishing.current = true;
    const secs = Math.min(elapsed, run.kind === "pomo" ? run.planned : 86400);
    const startedAt = new Date(run.startMs).toISOString();
    const endedAt = new Date(auto ? run.startMs + run.pausedMs + secs * 1000 : Date.now()).toISOString();
    const text = note.trim().slice(0, 1000) || null;
    setRun(null); store.set(RUN_KEY, null); setNote("");
    if (auto) beep();
    if (secs >= 60) {
      const rec: Rec = { id: crypto.randomUUID(), kind: run.kind, started_at: startedAt, ended_at: endedAt, seconds: secs, task_id: run.taskId, task_title: run.taskTitle, note: text };
      setRecs((a) => [rec, ...a]);
      const { error } = await supabase.from("focus_records").insert({ ...rec, user_id: userId });
      if (error) { setErr(error.message); setRecs((a) => a.filter((x) => x.id !== rec.id)); }
    }
    finishing.current = false;
  }, [run, elapsed, note, userId]);

  useEffect(() => { if (run && run.kind === "pomo" && run.pauseAt === null && elapsed >= run.planned) finish(true); }, [run, elapsed, finish]);
  useEffect(() => {
    document.title = run ? `${mmss(shown)} · Vazifam` : "Vazifam";
    return () => { document.title = "Vazifam"; };
  }, [run, shown]);

  const save = (r: Run | null) => { setRun(r); store.set(RUN_KEY, r ? JSON.stringify(r) : null); };
  const start = () => save({ kind, planned: minutes * 60, startMs: Date.now(), pausedMs: 0, pauseAt: null, taskId: pick?.id ?? null, taskTitle: pick?.title ?? null });
  const pause = () => run && save({ ...run, pauseAt: Date.now() });
  const resume = () => run && run.pauseAt !== null && save({ ...run, pausedMs: run.pausedMs + (Date.now() - run.pauseAt), pauseAt: null });
  const setMin = (m: number) => { setMinutes(m); store.set(MIN_KEY, String(m)); };

  const today = ymd(new Date());
  const s = useMemo(() => {
    const day = (r: Rec) => ymd(new Date(r.started_at));
    const td = recs.filter((r) => day(r) === today);
    const sum = (a: Rec[]) => a.reduce((n, r) => n + r.seconds, 0);
    return { tdRecs: td, tdPomo: td.filter((r) => r.kind === "pomo").length, tdSec: sum(td), allPomo: recs.filter((r) => r.kind === "pomo").length, allSec: sum(recs) };
  }, [recs, today]);

  const ring = useMemo(() => {
    const R = 128, C = 2 * Math.PI * R;
    if (activeKind === "pomo") {
      const frac = run ? Math.min(1, elapsed / planned) : 0;
      return (
        <svg className="ring" viewBox="0 0 280 280" aria-hidden="true">
          <circle cx="140" cy="140" r={R} className="ring-bg" />
          <circle cx="140" cy="140" r={R} className="ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 140 140)" />
        </svg>
      );
    }
    const lit = run ? elapsed % 60 : 0;
    return (
      <svg className="ring" viewBox="0 0 280 280" aria-hidden="true">
        {Array.from({ length: 60 }, (_, i) => (
          <line key={i} x1="140" y1="8" x2="140" y2={i % 5 === 0 ? 24 : 20} className={"tick" + (run && i <= lit && (lit > 0 || i === 0) ? " on" : "")} transform={`rotate(${i * 6} 140 140)`} />
        ))}
      </svg>
    );
  }, [activeKind, run, elapsed, planned]);

  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = addDays(new Date(), i - 6); const k = ymd(d);
    return { label: DOW[d.getDay()], sec: recs.filter((r) => ymd(new Date(r.started_at)) === k).reduce((n, r) => n + r.seconds, 0) };
  }), [recs]);
  const byHour = useMemo(() => {
    const h = Array(24).fill(0) as number[];
    recs.forEach((r) => { h[new Date(r.started_at).getHours()] += r.seconds; });
    return h;
  }, [recs]);

  const list = tasks.filter((t) => t.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 60);
  const taskName = run ? run.taskTitle : pick?.title ?? null;

  return (
    <div className="fc">
      <div className="fc-main">
        <header className="fc-head">
          <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
          <h1>Pomodoro</h1>
          {!run && (
            <div className="seg" role="tablist" aria-label="Rejim">
              {(["pomo", "stopwatch"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k === "pomo" ? "Pomo" : "Sekundomer"}</button>
              ))}
            </div>
          )}
          <span className="sp" />
          <div className="fc-menu">
            <button className="hbtn" aria-label="Menyu" onClick={() => setMenu((v) => !v)}>⋯</button>
            {menu && <><div className="pop-scrim" onClick={() => setMenu(false)} />
              <div className="fc-pop"><button onClick={() => { setStats(true); setMenu(false); }}><Icon n="habits" size={16} />Statistika</button></div></>}
          </div>
        </header>

        <div className="fc-center">
          <div className="fc-task">
            <button className="fc-pick" disabled={!!run} onClick={() => setPicking((v) => !v)} aria-haspopup="listbox">
              {taskName ?? "Vazifa tanlang"}<span aria-hidden="true"> ›</span>
            </button>
            {picking && !run && <>
              <div className="pop-scrim" onClick={() => setPicking(false)} />
              <div className="fc-list" role="listbox">
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Vazifa qidirish" aria-label="Vazifa qidirish" />
                <button className={!pick ? "on" : ""} onClick={() => { setPick(null); setPicking(false); }}>Vazifasiz</button>
                {list.map((t) => (
                  <button key={t.id} role="option" aria-selected={pick?.id === t.id} className={pick?.id === t.id ? "on" : ""}
                    onClick={() => { setPick({ id: t.id, title: t.title }); setPicking(false); setQ(""); }}>
                    <i style={{ background: QUADRANT[t.quadrant].color }} />{t.title}
                  </button>
                ))}
              </div></>}
          </div>

          <div className="fc-dial">
            {ring}
            <div className="fc-time" aria-live="off">{mmss(shown)}</div>
          </div>

          {!run && activeKind === "pomo" && (
            <div className="fc-dur" role="group" aria-label="Davomiylik">
              {DURATIONS.map((m) => <button key={m} className={m === minutes ? "on" : ""} onClick={() => setMin(m)}>{m} daq</button>)}
            </div>
          )}

          <div className="fc-btns">
            {!run && <button className="fc-start" onClick={start}>Boshlash</button>}
            {run && run.pauseAt === null && <button className="fc-ghost" onClick={pause}>Pauza</button>}
            {run && run.pauseAt !== null && <button className="fc-start sm" onClick={resume}>Davom etish</button>}
            {run && <button className="fc-ghost" onClick={() => finish(false)}>Tugatish</button>}
          </div>
          {run && run.pauseAt !== null && <div className="fc-hint">Pauzada</div>}
        </div>
      </div>

      <aside className="fc-side">
        {err && <div className="err bar">{err}</div>}
        {stats ? (
          <div className="fc-stats">
            <div className="fc-sh"><h2>Statistika</h2><button className="hbtn" onClick={() => setStats(false)}>Orqaga</button></div>
            <div className="fc-cards">
              <div><span>Jami pomo</span><b>{s.allPomo}</b></div>
              <div><span>Jami fokus</span><b>{hm(s.allSec)}</b></div>
            </div>
            <h3>Oxirgi 7 kun</h3>
            <div className="bars" role="img" aria-label="Oxirgi 7 kun fokus vaqti">
              {week.map((d, i) => { const mx = Math.max(...week.map((x) => x.sec), 1); return (
                <div key={i}><i style={{ height: `${Math.max(2, (d.sec / mx) * 100)}%` }} title={hm(d.sec)} /><span>{d.label}</span></div>); })}
            </div>
            <h3>Eng samarali soatlar</h3>
            <div className="bars hours" role="img" aria-label="Soatlar bo'yicha fokus vaqti">
              {byHour.map((sec, h) => { const mx = Math.max(...byHour, 1); return (
                <div key={h}><i style={{ height: `${Math.max(2, (sec / mx) * 100)}%` }} title={`${pad(h)}:00 · ${hm(sec)}`} /><span>{h % 6 === 0 ? pad(h) : ""}</span></div>); })}
            </div>
          </div>
        ) : run ? (
          <div className="fc-note">
            <h2>Fokus yozuvi</h2>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nima haqida o'ylayapsiz?" aria-label="Fokus yozuvi" maxLength={1000} />
          </div>
        ) : (
          <>
            <h2>Umumiy ko'rinish</h2>
            <div className="fc-cards">
              <div><span>Bugungi pomo</span><b>{s.tdPomo}</b></div>
              <div><span>Bugungi fokus</span><b>{hm(s.tdSec)}</b></div>
              <div><span>Jami pomo</span><b>{s.allPomo}</b></div>
              <div><span>Jami fokus</span><b>{hm(s.allSec)}</b></div>
            </div>
            <h2 className="fc-rh">Bugungi yozuvlar</h2>
            {s.tdRecs.length === 0 && <div className="empty sm">Hali yozuv yo'q.</div>}
            {s.tdRecs.map((r) => (
              <div key={r.id} className="fc-rec">
                <i className={r.kind} />
                <div><div className="fc-rt">{r.task_title ?? "Fokus"}</div>
                  <div className="fc-rs">{clock(r.started_at)}–{clock(r.ended_at)}{r.note ? ` · ${r.note.slice(0, 60)}` : ""}</div></div>
                <b>{hm(r.seconds)}</b>
              </div>
            ))}
          </>
        )}
      </aside>
    </div>
  );
}
