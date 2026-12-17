import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, configured } from "./supabase.ts";
import Login from "./Login.tsx";
import { KIND_LABEL, QUADRANT, type ListRow, type Sub, type Task } from "./types.ts";
import { addDays, niceDate, parseQuick, ymd } from "./parse.ts";
import DatePicker from "./DatePicker.tsx";

type View = "inbox" | "today" | "tomorrow" | "week" | "all";
const VIEWS: { id: View; label: string }[] = [
  { id: "inbox", label: "Kirish" }, { id: "today", label: "Bugun" }, { id: "tomorrow", label: "Ertaga" },
  { id: "week", label: "Keyingi 7 kun" }, { id: "all", label: "Hammasi" },
];

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <div className="center">...</div>;
  if (!session || !configured) return <Login />;
  return <Home />;
}

function Home() {
  const [owner, setOwner] = useState<"checking" | "ok" | "denied">("checking");
  const [tgId, setTgId] = useState<number | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<ListRow[]>([]);
  const [view, setView] = useState<View>("today");
  const [listId, setListId] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [addingList, setAddingList] = useState(false);
  const [newList, setNewList] = useState("");

  const load = useCallback(async () => {
    const [t, l] = await Promise.all([
      supabase.from("tasks").select("*").eq("done", false).order("due_on", { nullsFirst: false }).order("due_time", { nullsFirst: true }).order("created_at"),
      supabase.from("lists").select("*").order("position"),
    ]);
    if (t.error) setError(t.error.message); else { setError(""); setTasks(t.data as Task[]); }
    if (l.data) setLists(l.data as ListRow[]);
  }, []);

  useEffect(() => {
    (async () => {
      const { data, error: e } = await supabase.rpc("claim_owner");
      if (e || !data) { setOwner("denied"); return; }
      const id = await supabase.rpc("my_tg_id");
      setTgId(id.data as number);
      setOwner("ok");
      load();
    })();
  }, [load]);

  useEffect(() => {
    const re = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", re);
    window.addEventListener("focus", re);
    return () => { document.removeEventListener("visibilitychange", re); window.removeEventListener("focus", re); };
  }, [load]);

  const today = ymd(new Date());
  const tomorrow = ymd(addDays(new Date(), 1));
  const weekEnd = ymd(addDays(new Date(), 7));

  const counts = useMemo(() => ({
    inbox: tasks.filter((t) => !t.due_on).length,
    today: tasks.filter((t) => t.due_on && t.due_on <= today).length,
    tomorrow: tasks.filter((t) => t.due_on === tomorrow).length,
    week: tasks.filter((t) => t.due_on && t.due_on > today && t.due_on <= weekEnd).length,
    all: tasks.length,
  }), [tasks, today, tomorrow, weekEnd]);

  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    tasks.forEach((t) => t.tags.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [tasks]);
  const listCounts = useMemo(() => {
    const m = new Map<string, number>();
    tasks.forEach((t) => t.list_id && m.set(t.list_id, (m.get(t.list_id) ?? 0) + 1));
    return m;
  }, [tasks]);

  const visible = useMemo(() => tasks.filter((t) => {
    if (tag) return t.tags.includes(tag);
    if (listId) return t.list_id === listId;
    if (view === "inbox") return !t.due_on;
    if (view === "today") return t.due_on !== null && t.due_on <= today;
    if (view === "tomorrow") return t.due_on === tomorrow;
    if (view === "week") return t.due_on !== null && t.due_on > today && t.due_on <= weekEnd;
    return true;
  }), [tasks, view, listId, tag, today, tomorrow, weekEnd]);

  const overdue = view === "today" && !listId && !tag ? visible.filter((t) => t.due_on! < today) : [];
  const rest = visible.filter((t) => !overdue.includes(t));
  const selected = tasks.find((t) => t.id === selId) ?? null;
  const title = tag ? "#" + tag : listId ? lists.find((l) => l.id === listId)?.name ?? "" : VIEWS.find((v) => v.id === view)!.label;

  async function add(raw: string, quadrant: 1 | 2 | 3 | 4) {
    const p = parseQuick(raw);
    if (!p.title || tgId === null) return;
    let dueOn = p.dueOn;
    if (!dueOn && !listId && !tag && view === "today") dueOn = today;
    if (!dueOn && !listId && !tag && view === "tomorrow") dueOn = tomorrow;
    const tags = [...new Set([...(tag ? [tag] : []), ...p.tags])];
    const { error: e } = await supabase.from("tasks").insert({
      user_id: tgId, title: p.title.slice(0, 200), kind: "oneoff", quadrant,
      due_on: dueOn, due_time: p.dueTime, list_id: listId, tags,
    });
    if (e) setError(e.message); else load();
  }
  const go = (fn: () => void) => { fn(); setSelId(null); setMenu(false); };
  async function createList() {
    const name = newList.trim().slice(0, 60);
    setAddingList(false); setNewList("");
    if (!name || tgId === null) return;
    const COLORS = ["#4C6EF5", "#0F766E", "#E08A1E", "#D64545", "#8E5BD9", "#2E8B57"];
    const { data, error: e } = await supabase.from("lists").insert({ user_id: tgId, name, color: COLORS[lists.length % COLORS.length], position: lists.length }).select().single();
    if (e) setError(e.message); else { await load(); setListId((data as ListRow).id); setTag(null); }
  }
  async function renameList(l: ListRow) {
    const name = prompt("Ro'yxat nomi", l.name)?.trim().slice(0, 60);
    if (!name || name === l.name) return;
    const { error: e } = await supabase.from("lists").update({ name }).eq("id", l.id);
    if (e) setError(e.message); else load();
  }
  async function deleteList(l: ListRow) {
    if (!confirm(`"${l.name}" ro'yxati o'chirilsinmi? Vazifalar o'chmaydi, Kirish'ga o'tadi.`)) return;
    const { error: e } = await supabase.from("lists").delete().eq("id", l.id);
    if (e) { setError(e.message); return; }
    setListId(null); setView("inbox"); load();
  }
  async function toggle(t: Task) {
    setTasks((all) => all.filter((x) => x.id !== t.id)); // optimistic: completed tasks leave the open list
    const { error: e } = await supabase.from("tasks").update({ done: true, done_at: new Date().toISOString() }).eq("id", t.id);
    if (e) setError(e.message);
    load();
  }
  async function patch(id: string, p: Partial<Task>) {
    setTasks((all) => all.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const { error: e } = await supabase.from("tasks").update(p).eq("id", id);
    if (e) { setError(e.message); load(); }
  }
  async function remove(id: string) {
    setSelId(null);
    const { error: e } = await supabase.from("tasks").delete().eq("id", id);
    if (e) setError(e.message);
    load();
  }

  if (owner === "checking") return <div className="center">...</div>;
  if (owner === "denied") return (
    <div className="center"><div className="login-card"><p>Bu ilova faqat egasi uchun. Bu hisob egasi emas.</p>
      <button onClick={() => supabase.auth.signOut()}>Chiqish</button></div></div>
  );

  const row = (t: Task) => (
    <div key={t.id} className={"row" + (t.id === selId ? " sel" : "")} onClick={() => setSelId(t.id)}>
      <button className="check" aria-label="Bajarildi" style={{ borderColor: QUADRANT[t.quadrant].color }}
        onClick={(e) => { e.stopPropagation(); toggle(t); }} />
      <div className="row-body">
        <div className="row-title">{t.title}</div>
        <div className="row-meta">
          {t.due_on && <span className={t.due_on < today ? "late" : ""}>{niceDate(t.due_on, t.due_time)}</span>}
          {t.list_id && <span>{lists.find((l) => l.id === t.list_id)?.name}</span>}
          {t.kind !== "oneoff" && <span>{KIND_LABEL[t.kind] ?? t.kind}</span>}
          {t.tags.map((x) => <span key={x} className="tg">#{x}</span>)}
        </div>
      </div>
    </div>
  );

  return (
    <div className={"app" + (selected ? " has-sel" : "")}>
      {menu && <div className="side-scrim" onClick={() => setMenu(false)} />}
      <aside className={"side" + (menu ? " open" : "")}>
        <div className="brand"><span className="logo">✓</span><span>Vazifam</span></div>
        {VIEWS.map((v) => (
          <button key={v.id} className={"nav" + (!listId && !tag && view === v.id ? " on" : "")}
            onClick={() => go(() => { setView(v.id); setListId(null); setTag(null); })}>
            <span>{v.label}</span><span className="cnt">{counts[v.id] || ""}</span>
          </button>
        ))}
        <div className="sec"><span>RO'YXATLAR</span><button aria-label="Ro'yxat qo'shish" onClick={() => setAddingList(true)}>+</button></div>
        {lists.map((l) => (
          <button key={l.id} className={"nav" + (listId === l.id ? " on" : "")} onClick={() => go(() => { setListId(l.id); setTag(null); })}>
            <span className="lname"><i className="dot" style={{ background: l.color }} />{l.name}</span><span className="cnt">{listCounts.get(l.id) || ""}</span>
          </button>
        ))}
        {addingList && <input className="newlist" autoFocus placeholder="Nomi, Enter" value={newList} onChange={(e) => setNewList(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") createList(); if (e.key === "Escape") { setAddingList(false); setNewList(""); } }} onBlur={createList} />}
        {tagCounts.length > 0 && <div className="sec"><span>TEGLAR</span></div>}
        {tagCounts.map(([x, n]) => (
          <button key={x} className={"nav" + (tag === x ? " on" : "")} onClick={() => go(() => { setTag(x); setListId(null); })}>
            <span>#{x}</span><span className="cnt">{n}</span>
          </button>
        ))}
        <button className="nav quiet" onClick={() => supabase.auth.signOut()}>Chiqish</button>
      </aside>

      <section className="mid">
        <header>
          <button className="menubtn" aria-label="Menyu" onClick={() => setMenu(true)}>☰</button>
          <div className="htext"><h1>{title}</h1><div className="sub">{visible.length} ta vazifa</div></div>
          {listId && !tag && (() => { const l = lists.find((x) => x.id === listId); return l ? (
            <div className="hact"><button onClick={() => renameList(l)}>Nomi</button><button onClick={() => deleteList(l)}>O'chirish</button></div>) : null; })()}
        </header>
        <div className="desk-add"><QuickAdd onAdd={add} /></div>
        {error && <div className="err bar">{error}</div>}
        {overdue.length > 0 && <><div className="grp late">Kechikkan <span>{overdue.length}</span></div>{overdue.map(row)}</>}
        {rest.length > 0 && <>{view === "today" && !listId && <div className="grp">Bugun <span>{rest.length}</span></div>}{rest.map(row)}</>}
        {visible.length === 0 && <div className="empty">Vazifa yo'q. Yuqoridan qo'shing.</div>}
      </section>

      {selected && <Detail key={selected.id} t={selected} lists={lists} onClose={() => setSelId(null)}
        onPatch={(p) => patch(selected.id, p)} onDelete={() => remove(selected.id)} onDone={() => { toggle(selected); setSelId(null); }} />}

      <nav className="tabs">
        {VIEWS.filter((v) => v.id !== "week").map((v) => (
          <button key={v.id} className={!listId && !tag && view === v.id ? "on" : ""} onClick={() => { setView(v.id); setListId(null); setTag(null); }}>
            {v.label}{counts[v.id] ? <i>{counts[v.id]}</i> : null}
          </button>
        ))}
      </nav>
      <button className="fab" aria-label="Vazifa qo'shish" onClick={() => setSheet(true)}>+</button>
      {sheet && <div className="scrim" onClick={() => setSheet(false)}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <QuickAdd sheet autoFocus onAdd={(r, q) => { add(r, q); setSheet(false); }} />
        </div>
      </div>}
    </div>
  );
}

function QuickAdd({ onAdd, sheet = false, autoFocus = false }: { onAdd: (raw: string, q: 1 | 2 | 3 | 4) => void; sheet?: boolean; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState<1 | 2 | 3 | 4>(4);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  const p = parseQuick(text);
  const submit = () => { if (!p.title) return; onAdd(text, q); setText(""); };
  return (
    <div className={sheet ? "qa sheetmode" : "qa"}>
      <input ref={ref} value={text} placeholder="Masalan: ertaga 18:00 soliq to'lovi" aria-label="Yangi vazifa"
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
      {text && (p.dueOn || p.dueTime) && (
        <div className="chips"><span className="chip hl">{niceDate(p.dueOn, p.dueTime)}</span>
          <span className="hint">Sana matndan tanildi</span></div>
      )}
      {sheet && (
        <div className="qgrid">
          {([1, 2, 3, 4] as const).map((n) => (
            <button key={n} className={"qbtn" + (q === n ? " on" : "")} style={q === n ? { borderColor: QUADRANT[n].color } : {}} onClick={() => setQ(n)}>
              <i style={{ background: QUADRANT[n].color }} />{QUADRANT[n].label}
            </button>
          ))}
        </div>
      )}
      {sheet && <button className="primary" disabled={!p.title} onClick={submit}>Qo'shish</button>}
    </div>
  );
}

function Detail({ t, lists, onClose, onPatch, onDelete, onDone }: {
  t: Task; lists: ListRow[]; onClose: () => void; onPatch: (p: Partial<Task>) => void; onDelete: () => void; onDone: () => void;
}) {
  const [title, setTitle] = useState(t.title);
  const [notes, setNotes] = useState(t.notes ?? "");
  const [picking, setPicking] = useState(false);
  return (
    <aside className="detail">
      <div className="d-top"><button className="back" onClick={onClose}>← Orqaga</button>
        <button className="primary sm" onClick={onDone}>Bajarildi</button></div>
      <input className="d-title" value={title} aria-label="Nomi" onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title !== t.title && onPatch({ title: title.trim().slice(0, 200) })} />
      <div className="field"><label>Sana</label>
        <button className="datebtn" onClick={() => setPicking(true)}>{t.due_on ? niceDate(t.due_on, t.due_time) : "Sana qo'yish"}</button>
      </div>
      {picking && <DatePicker dueOn={t.due_on} dueTime={t.due_time} onClose={() => setPicking(false)}
        onApply={(d, tm) => onPatch({ due_on: d, due_time: tm })} />}
      <div className="field top"><label>Kvadrant</label>
        <div className="qgrid">
          {([1, 2, 3, 4] as const).map((n) => (
            <button key={n} className={"qbtn" + (t.quadrant === n ? " on" : "")} style={t.quadrant === n ? { borderColor: QUADRANT[n].color } : {}} onClick={() => onPatch({ quadrant: n })}>
              <i style={{ background: QUADRANT[n].color }} />{QUADRANT[n].label}
            </button>
          ))}
        </div>
      </div>
      <div className="field"><label>Ro'yxat</label>
        <select value={t.list_id ?? ""} onChange={(e) => onPatch({ list_id: e.target.value || null })}>
          <option value="">Kirish</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select></div>
      <div className="field"><label>Tur</label><span>{KIND_LABEL[t.kind] ?? t.kind}</span></div>
      <TagsField tags={t.tags} onChange={(tags) => onPatch({ tags })} />
      <Subtasks taskId={t.id} userId={t.user_id} />
      <textarea placeholder="Izoh qo'shing..." value={notes} onChange={(e) => setNotes(e.target.value)}
        onBlur={() => notes !== (t.notes ?? "") && onPatch({ notes: notes || null })} />
      <button className="danger" onClick={() => confirm("Vazifa o'chirilsinmi?") && onDelete()}>O'chirish</button>
    </aside>
  );
}

function TagsField({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [v, setV] = useState("");
  const add = () => {
    const x = v.trim().replace(/^#/, "").toLowerCase().slice(0, 30);
    setV("");
    if (x && !tags.includes(x)) onChange([...tags, x]);
  };
  return (
    <div className="field wrap"><label>Teg</label>
      <div className="taglist">
        {tags.map((x) => <span key={x} className="chip">#{x}<button aria-label={`${x} tegini olib tashlash`} onClick={() => onChange(tags.filter((y) => y !== x))}>×</button></span>)}
        <input className="taginput" value={v} placeholder="teg qo'shish" aria-label="Yangi teg" onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
      </div>
    </div>
  );
}

function Subtasks({ taskId, userId }: { taskId: string; userId: number }) {
  const [subs, setSubs] = useState<Sub[]>([]);
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("subtasks").select("*").eq("task_id", taskId).order("position").order("created_at");
    if (error) setErr(error.message); else setSubs(data as Sub[]);
  }, [taskId]);
  useEffect(() => { load(); }, [load]);
  async function add() {
    const title = v.trim().slice(0, 200);
    setV("");
    if (!title) return;
    const { error } = await supabase.from("subtasks").insert({ user_id: userId, task_id: taskId, title, position: subs.length });
    if (error) setErr(error.message); else load();
  }
  async function toggle(s: Sub) {
    setSubs((all) => all.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)));
    const { error } = await supabase.from("subtasks").update({ done: !s.done }).eq("id", s.id);
    if (error) { setErr(error.message); load(); }
  }
  async function del(s: Sub) {
    setSubs((all) => all.filter((x) => x.id !== s.id));
    const { error } = await supabase.from("subtasks").delete().eq("id", s.id);
    if (error) { setErr(error.message); load(); }
  }
  const done = subs.filter((x) => x.done).length;
  return (
    <div className="subs">
      <div className="subs-h">Ichki vazifalar{subs.length ? ` · ${done}/${subs.length}` : ""}</div>
      {subs.map((x) => (
        <div key={x.id} className={"sub-row" + (x.done ? " done" : "")}>
          <button className={"sbox" + (x.done ? " on" : "")} aria-label={x.done ? "Qaytarish" : "Bajarildi"} onClick={() => toggle(x)}>{x.done ? "✓" : ""}</button>
          <span>{x.title}</span>
          <button className="sdel" aria-label="O'chirish" onClick={() => del(x)}>×</button>
        </div>
      ))}
      <input className="subinput" value={v} placeholder="+ Ichki vazifa qo'shish" aria-label="Yangi ichki vazifa"
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
      {err && <div className="err">{err}</div>}
    </div>
  );
}
