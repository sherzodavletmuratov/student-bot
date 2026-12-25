import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase.ts";
import { addDays, ymd } from "./parse.ts";
import type { Countdown, Task } from "./types.ts";

export const CD_KINDS: [Countdown["kind"], string, string][] = [
  ["holiday", "🎉", "Bayram"], ["trial", "🆓", "Bepul sinov"], ["exam", "📝", "Imtihon"], ["project", "🚀", "Loyiha"],
  ["goal", "🎯", "Maqsad"], ["task", "🔗", "Vazifa"], ["other", "✨", "Boshqa"],
];
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const WD = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
const at = (d: string) => new Date(d + "T00:00:00");
const diffDays = (a: string, b: string) => Math.round((at(a).getTime() - at(b).getTime()) / 864e5);
const nice = (d: string) => { const x = at(d); return `${WD[x.getDay()]}, ${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()}`; };

type Form = { id?: string; title: string; kind: Countdown["kind"]; target_on: string; repeat_yearly: boolean; task_id: string | null };

/** The date a countdown really points at: the linked task's deadline, or the next yearly occurrence. */
function effective(c: Countdown, tasks: Task[], today: string): string {
  const t = c.task_id ? tasks.find((x) => x.id === c.task_id) : undefined;
  if (t?.due_on) return t.due_on;
  if (c.repeat_yearly) {
    const [, m, d] = c.target_on.split("-");
    const thisYear = `${today.slice(0, 4)}-${m}-${d}`;
    return thisYear >= today ? thisYear : `${Number(today.slice(0, 4)) + 1}-${m}-${d}`;
  }
  return c.target_on;
}

export default function CountdownView({ userId, tasks, onMenu }: { userId: number; tasks: Task[]; onMenu: () => void }) {
  const [items, setItems] = useState<Countdown[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [err, setErr] = useState("");
  const today = ymd(new Date());

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("countdowns").select("*").order("target_on");
    if (error) setErr(error.message); else { setErr(""); setItems(data as Countdown[]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => items.map((c) => {
    const t = c.task_id ? tasks.find((x) => x.id === c.task_id) : undefined;
    const date = effective(c, tasks, today);
    return { c, date, title: t?.title ?? c.title, diff: diffDays(date, today) };
  }), [items, tasks, today]);
  const upcoming = rows.filter((r) => r.diff >= 0).sort((a, b) => a.diff - b.diff);
  const past = rows.filter((r) => r.diff < 0).sort((a, b) => b.diff - a.diff);
  const openTasks = useMemo(() => tasks.filter((t) => !t.inbox).sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999")), [tasks]);

  async function save() {
    if (!form) return;
    const title = form.title.trim().slice(0, 120);
    if (!title || !form.target_on) return;
    const row = { user_id: userId, title, kind: form.kind, target_on: form.target_on, repeat_yearly: form.repeat_yearly && !form.task_id, task_id: form.kind === "task" ? form.task_id : null };
    const { error } = form.id ? await supabase.from("countdowns").update(row).eq("id", form.id) : await supabase.from("countdowns").insert(row);
    if (error) { setErr(error.message); return; }
    setForm(null);
    load();
  }
  async function del() {
    if (!form?.id || !confirm("Countdown o'chirilsinmi?")) return;
    const { error } = await supabase.from("countdowns").delete().eq("id", form.id);
    if (error) setErr(error.message); else { setForm(null); load(); }
  }
  const openNew = () => setForm({ title: "", kind: "holiday", target_on: ymd(addDays(new Date(), 7)), repeat_yearly: false, task_id: null });
  const edit = (c: Countdown) => setForm({ id: c.id, title: c.title, kind: c.kind, target_on: c.target_on, repeat_yearly: c.repeat_yearly, task_id: c.task_id });

  const card = ({ c, date, title, diff }: (typeof rows)[number]) => {
    const emoji = CD_KINDS.find((k) => k[0] === c.kind)?.[1] ?? "✨";
    const start = ymd(new Date(c.created_at));
    const total = Math.max(1, diffDays(date, start));
    const pct = diff >= 0 && !c.repeat_yearly ? Math.min(100, Math.max(0, Math.round(((total - diff) / total) * 100))) : null;
    return (
      <button key={c.id} className={"cd-card" + (diff < 0 ? " past" : diff === 0 ? " now" : diff <= 7 ? " soon" : "")} onClick={() => edit(c)}>
        <span className="cd-top"><span className="cd-emo">{emoji}</span>{c.repeat_yearly && <span className="cd-rep" title="Har yili">↻</span>}</span>
        <span className="cd-title">{title}</span>
        <span className="cd-num">{diff === 0 ? "Bugun!" : Math.abs(diff)}</span>
        <span className="cd-unit">{diff === 0 ? "kun keldi" : diff > 0 ? "kun qoldi" : "kun o'tdi"}</span>
        <span className="cd-date">{nice(date)}</span>
        {pct !== null && <span className="cd-bar"><i style={{ width: pct + "%" }} /></span>}
      </button>
    );
  };

  return (
    <div className="cd">
      <header className="vh">
        <button className="menubtn" aria-label="Menyu" onClick={onMenu}>☰</button>
        <div className="htext"><h1>Countdown</h1><div className="sub">Qancha qolgan va qancha o'tgan</div></div>
        <button className="cd-new" onClick={openNew}>+ Qo'shish</button>
      </header>
      {err && <div className="err bar">{err}</div>}
      {upcoming.length > 0 && <div className="cd-grid">{upcoming.map(card)}</div>}
      {past.length > 0 && <><div className="cd-h">O'tganlar</div><div className="cd-grid">{past.map(card)}</div></>}
      {items.length === 0 && !err && <div className="empty">Hali hech narsa yo'q. Bayram, imtihon yoki bepul sinov tugashini qo'shing.</div>}

      {form && (
        <div className="cd-scrim" onClick={() => setForm(null)}>
          <div className="cd-sheet cd-form" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Countdown">
            <div className="cd-kinds">
              {CD_KINDS.map(([k, emo, label]) => (
                <button key={k} className={"cd-kind" + (form.kind === k ? " on" : "")}
                  onClick={() => setForm({ ...form, kind: k, repeat_yearly: k === "holiday" ? form.repeat_yearly : false, task_id: k === "task" ? form.task_id : null })}>{emo} {label}</button>
              ))}
            </div>
            {form.kind === "task" && (
              <select className="cd-in" value={form.task_id ?? ""} aria-label="Vazifa"
                onChange={(e) => { const t = tasks.find((x) => x.id === e.target.value); setForm({ ...form, task_id: t?.id ?? null, title: form.title || t?.title || "", target_on: t?.due_on ?? form.target_on }); }}>
                <option value="">Vazifani tanlang…</option>
                {openTasks.map((t) => <option key={t.id} value={t.id}>{t.title}{t.due_on ? ` · ${t.due_on.slice(5).replace("-", ".")}` : ""}</option>)}
              </select>
            )}
            <input className="cd-in" autoFocus value={form.title} placeholder="Nomi: masalan, Navro'z, Netflix sinovi tugashi" aria-label="Nomi"
              onChange={(e) => setForm({ ...form, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && save()} />
            <input className="cd-in" type="date" value={form.target_on} aria-label="Sana" onChange={(e) => setForm({ ...form, target_on: e.target.value })} />
            <div className="cd-quick">
              {([["Ertaga", 1], ["+7 kun", 7], ["+30 kun", 30], ["+90 kun", 90], ["+1 yil", 365]] as const).map(([l, n]) => (
                <button key={l} onClick={() => setForm({ ...form, target_on: ymd(addDays(new Date(), n)) })}>{l}</button>
              ))}
            </div>
            {form.kind === "holiday" && (
              <label className="cd-chk"><input type="checkbox" checked={form.repeat_yearly} onChange={(e) => setForm({ ...form, repeat_yearly: e.target.checked })} /> Har yili takrorlansin</label>
            )}
            {form.kind === "task" && form.task_id && <div className="cd-hint">Sana vazifaning muddatidan olinadi va u o'zgarsa, o'zi yangilanadi.</div>}
            <div className="cd-act">
              {form.id && <button className="danger-t" onClick={del}>O'chirish</button>}
              <span />
              <button onClick={() => setForm(null)}>Bekor</button>
              <button className="primary" disabled={!form.title.trim() || !form.target_on || (form.kind === "task" && !form.task_id)} onClick={save}>Saqlash</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
