import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, configured } from "./supabase.ts";
import Login from "./Login.tsx";
import { KIND_LABEL, KIND_OPTIONS, QUADRANT, QUADRANT_ORDER, type ListRow, type Sub, type Task } from "./types.ts";
import { addDays, niceDate, parseQuick, shortDate, ymd } from "./parse.ts";
import DatePicker from "./DatePicker.tsx";
import MatrixView from "./MatrixView.tsx";
import CalendarView from "./CalendarView.tsx";
import HabitsView from "./HabitsView.tsx";
import { Icon } from "./Icons.tsx";
import FocusView from "./FocusView.tsx";
import CountdownView from "./CountdownView.tsx";
import BlocksEditor from "./Blocks.tsx";
import { ImageStrip, useTaskImages } from "./Images.tsx";
import { downloadBackup, parseBackup, restoreBackup } from "./backup.ts";
import { NEXT_THEME, THEME_LABEL, getTheme, setTheme, type Theme } from "./theme.ts";

type Mode = "tasks" | "matrix" | "calendar" | "focus" | "habits" | "countdown";
type View = "inbox" | "today" | "late" | "tomorrow" | "week" | "all" | "done";
const SHOW_FOCUS = true;
const MONTH_L = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const WD = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const parseDay = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd); };
const VIEWS: { id: Exclude<View, "done">; label: string }[] = [
  { id: "inbox", label: "Inbox" }, { id: "today", label: "Bugun" }, { id: "late", label: "Kechikkan" }, { id: "tomorrow", label: "Ertaga" },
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
  const [mode, setMode] = useState<Mode>("tasks");
  const [ctx, setCtx] = useState<{ t: Task; x: number; y: number } | null>(null);
  const [focusSub, setFocusSub] = useState<string | null>(null);
  const [theme, setThemeState] = useState<Theme>(getTheme());
  const [doneTasks, setDoneTasks] = useState<Task[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  type Over = { rid?: string; pos?: "b" | "a"; q?: number } | null;
  const [rd, setRd] = useState<{ id: string; text: string; x: number; y: number; w: number; over: Over } | null>(null);
  const rowDragging = useRef(false);
  const justDragged = useRef(false);

  const load = useCallback(async () => {
    const [t, l, sb] = await Promise.all([
      supabase.from("tasks").select("*").eq("done", false).order("due_on", { nullsFirst: false }).order("due_time", { nullsFirst: true }).order("created_at"),
      supabase.from("lists").select("*").order("position"),
      supabase.from("subtasks").select("*").order("position").order("created_at"),
    ]);
    if (sb.data) setSubs(sb.data as Sub[]);
    if (t.error) setError(t.error.message); else { setError(""); setTasks(t.data as Task[]); }
    if (l.data) setLists(l.data as ListRow[]);
  }, []);

  const loadDone = useCallback(async () => {
    const { data, error: e } = await supabase.from("tasks").select("*").eq("done", true).order("done_at", { ascending: false }).limit(100);
    if (e) setError(e.message); else setDoneTasks(data as Task[]);
  }, []);

  useEffect(() => {
    (async () => {
      const [c, idr] = await Promise.all([supabase.rpc("claim_owner"), supabase.rpc("my_tg_id"), load()]);
      if (c.error || !c.data) { setOwner("denied"); return; }
      const id = idr.data ?? (await supabase.rpc("my_tg_id")).data;
      if (id === null || id === undefined) { setOwner("denied"); return; }
      setTgId(id as number);
      setOwner("ok");
      if (idr.data === null || idr.data === undefined) load();
    })();
  }, [load]);

  useEffect(() => {
    const re = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", re);
    window.addEventListener("focus", re);
    return () => { document.removeEventListener("visibilitychange", re); window.removeEventListener("focus", re); };
  }, [load]);

  useEffect(() => { if (view === "done" && owner === "ok") loadDone(); }, [view, owner, loadDone]);

  // Phone "back": every screen change is a history entry, so Back closes the task / menu / sheet or returns to the previous screen.
  const nav = [mode, view, listId, tag, selId, menu, sheet] as const;
  const navKey = JSON.stringify(nav);
  useEffect(() => {
    const cur = (history.state as { nk?: string } | null)?.nk;
    if (cur === undefined) history.replaceState({ nk: navKey, nav }, "");
    else if (cur !== navKey) history.pushState({ nk: navKey, nav }, "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navKey]);
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const n = (e.state as { nav?: [Mode, View, string | null, string | null, string | null, boolean, boolean] } | null)?.nav;
      if (!n) return;
      setMode(n[0]); setView(n[1]); setListId(n[2]); setTag(n[3]); setSelId(n[4]); setMenu(n[5]); setSheet(n[6]); setCtx(null);
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  const today = ymd(new Date());
  const tomorrow = ymd(addDays(new Date(), 1));
  const weekEnd = ymd(addDays(new Date(), 7));

  const subDue = useMemo(() => subs.filter((x) => !x.done && x.due_on && tasks.some((t) => t.id === x.task_id)), [subs, tasks]);
  const counts = useMemo(() => ({
    inbox: tasks.filter((t) => t.inbox === true).length,
    today: tasks.filter((t) => t.due_on === today).length + subDue.filter((x) => x.due_on === today).length,
    late: tasks.filter((t) => t.due_on && t.due_on < today).length + subDue.filter((x) => x.due_on! < today).length,
    tomorrow: tasks.filter((t) => t.due_on === tomorrow).length,
    week: tasks.filter((t) => t.due_on && t.due_on >= today && t.due_on <= weekEnd).length + subDue.filter((x) => x.due_on! >= today && x.due_on! <= weekEnd).length,
    all: tasks.length,
  }), [tasks, subDue, today, tomorrow, weekEnd]);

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

  const ordered = useMemo(() => [...tasks].sort((a, b) =>
    (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || (a.due_time ?? "").localeCompare(b.due_time ?? "") || a.created_at.localeCompare(b.created_at)), [tasks]);
  const needle = q.trim().toLowerCase();
  const match = (t: Task) => !needle || t.title.toLowerCase().includes(needle) || (t.notes ?? "").toLowerCase().includes(needle)
    || t.tags.some((x) => x.toLowerCase().includes(needle)) || subs.some((x) => x.task_id === t.id && x.title.toLowerCase().includes(needle));
  const byRank = (a: Task, b: Task) => a.rank - b.rank || a.created_at.localeCompare(b.created_at);
  const visible = useMemo(() => {
    if (needle && mode === "tasks") return ordered.filter(match);
    const list = ordered.filter((t) => {
      if (tag) return t.tags.includes(tag);
      if (listId) return t.list_id === listId;
      if (view === "inbox") return t.inbox === true;
      if (view === "today") return t.due_on === today;
      if (view === "late") return t.due_on !== null && t.due_on < today;
      if (view === "tomorrow") return t.due_on === tomorrow;
      if (view === "week") return t.due_on !== null && t.due_on >= today && t.due_on <= weekEnd;
      return true;
    });
    return (view === "all" || !!listId) && !tag
      ? list.sort((a, b) => QUADRANT_ORDER.indexOf(a.quadrant) - QUADRANT_ORDER.indexOf(b.quadrant) || byRank(a, b)) : list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered, view, listId, tag, today, tomorrow, weekEnd, needle, subs, mode]);

  const plain = !listId && !tag;
  const grouped = (view === "all" && plain) || (!!listId && !tag);
  const searching = needle !== "" && mode === "tasks";
  // "Bugungi 3 ta": tasks due today come first, free slots are filled with the most important open tasks.
  const top3 = useMemo(() => {
    if (!(view === "today" && plain && !searching && mode === "tasks")) return [];
    const imp = (x: Task, y: Task) => QUADRANT_ORDER.indexOf(x.quadrant) - QUADRANT_ORDER.indexOf(y.quadrant) || byRank(x, y) || (x.due_on ?? "9999").localeCompare(y.due_on ?? "9999");
    const open = tasks.filter((t) => !t.inbox);
    const picked = open.filter((t) => t.due_on === today).sort(imp).slice(0, 3);
    if (picked.length < 3) {
      const ids = new Set(picked.map((t) => t.id));
      picked.push(...open.filter((t) => !ids.has(t.id)).sort(imp).slice(0, 3 - picked.length));
    }
    return picked;
  }, [tasks, view, plain, searching, mode, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const top3Ids = useMemo(() => new Set(top3.map((t) => t.id)), [top3]);
  const rest = visible;
  const dayLabel = (d: string) => {
    const dt = parseDay(d);
    return d === today ? `${WD[dt.getDay()]}, Bugun` : d === tomorrow ? `${WD[dt.getDay()]}, Ertaga` : `${WD[dt.getDay()]}, ${dt.getDate()} ${MONTH_L[dt.getMonth()]}`;
  };
  const dateViews = plain && !searching && (view === "today" || view === "week" || view === "late");
  const subsShown = !dateViews ? [] : subDue.filter((x) => view === "today" ? x.due_on === today : view === "late" ? x.due_on! < today : x.due_on! >= today && x.due_on! <= weekEnd);
  const restSubs = subsShown;
  const byDay = (): [string, string, Task[], Sub[]][] => {
    const m = new Map<string, { ts: Task[]; ss: Sub[] }>();
    const slot = (k: string) => { if (!m.has(k)) m.set(k, { ts: [], ss: [] }); return m.get(k)!; };
    rest.forEach((t) => slot(t.due_on ?? "").ts.push(t));
    restSubs.forEach((x) => slot(x.due_on ?? "").ss.push(x));
    return [...m.entries()].sort((a, b) => (a[0] || "9999").localeCompare(b[0] || "9999")).map(([k, v]) => [k || "none", k ? dayLabel(k) : "Sanasiz", v.ts, v.ss]);
  };
  const fold = (k: string) => setFolded((x) => { const n = new Set(x); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const grp = (id: string, label: string, n: number, late = false) => (
    <button className={"grp" + (late ? " late" : "")} aria-expanded={!folded.has(id)} onClick={() => fold(id)}>
      <span className={"chev" + (folded.has(id) ? " shut" : "")}>⌄</span>{label}<span>{n}</span>
    </button>
  );
  const doneGroups = (): [string, Task[]][] => {
    const m = new Map<string, Task[]>();
    doneTasks.forEach((t) => { const k = ymd(new Date(t.done_at ?? t.created_at)); m.set(k, [...(m.get(k) ?? []), t]); });
    const y = ymd(addDays(new Date(), -1));
    return [...m.entries()].map(([k, v]) => [k === today ? "Bugun" : k === y ? "Kecha" : `${k.slice(8)}.${k.slice(5, 7)}.${k.slice(0, 4)}`, v]);
  };
  const addHint = view === "inbox" && plain ? "Xayolingizdagini tez yozing, keyin saralaysiz" : `${tag ? "#" + tag : listId ? `"${lists.find((l) => l.id === listId)?.name ?? ""}"` : "Hammasi"}ga qo'shish: ertaga 18:00 soliq to'lovi`;
  const selected = tasks.find((t) => t.id === selId) ?? null;
  const isDone = mode === "tasks" && view === "done" && !listId && !tag;
  const title = tag ? "#" + tag : listId ? lists.find((l) => l.id === listId)?.name ?? "" : isDone ? "Bajarilganlar" : VIEWS.find((v) => v.id === view)!.label;

  async function add(raw: string, quadrant: 1 | 2 | 3 | 4, defDue: string | null = null) {
    const p = parseQuick(raw);
    if (!p.title || tgId === null) return;
    let dueOn = p.dueOn ?? defDue;
    if (!dueOn && mode === "tasks" && !listId && !tag && view === "today") dueOn = today;
    if (!dueOn && mode === "tasks" && !listId && !tag && view === "tomorrow") dueOn = tomorrow;
    const tags = [...new Set([...(tag ? [tag] : []), ...p.tags])];
    const id = crypto.randomUUID();
    const toInbox = mode === "tasks" && !listId && !tag && (view === "inbox" || view === "all") && !dueOn && quadrant === 4;
    const row = { id, user_id: tgId, title: p.title.slice(0, 200), kind: "oneoff", quadrant, due_on: dueOn, due_time: p.dueTime,
      list_id: mode === "tasks" ? listId : null, tags, ...(toInbox ? { inbox: true } : {}) };
    setTasks((a) => [...a, { ...row, done: false, done_at: null, notes: null, created_at: new Date().toISOString(), rank: 1000000 } as Task]);
    const { error: e } = await supabase.from("tasks").insert(row);
    if (e) { setError(e.message); setTasks((a) => a.filter((x) => x.id !== id)); }
  }
  const go = (fn: () => void) => { fn(); setSelId(null); setMenu(false); };
  async function createList() {
    const name = newList.trim().slice(0, 60);
    setAddingList(false); setNewList("");
    if (!name || tgId === null) return;
    const COLORS = ["#4C6EF5", "#0F766E", "#E08A1E", "#D64545", "#8E5BD9", "#2E8B57"];
    const l: ListRow = { id: crypto.randomUUID(), name, color: COLORS[lists.length % COLORS.length], position: lists.length };
    setLists((a) => [...a, l]); setListId(l.id); setTag(null);
    const { error: e } = await supabase.from("lists").insert({ ...l, user_id: tgId });
    if (e) { setError(e.message); load(); }
  }
  async function renameList(l: ListRow) {
    const name = prompt("Ro'yxat nomi", l.name)?.trim().slice(0, 60);
    if (!name || name === l.name) return;
    setLists((a) => a.map((x) => (x.id === l.id ? { ...x, name } : x)));
    const { error: e } = await supabase.from("lists").update({ name }).eq("id", l.id);
    if (e) { setError(e.message); load(); }
  }
  async function deleteList(l: ListRow) {
    if (!confirm(`"${l.name}" ro'yxati o'chirilsinmi? Vazifalar o'chmaydi, Inbox'ga o'tadi.`)) return;
    setLists((a) => a.filter((x) => x.id !== l.id));
    setTasks((a) => a.map((x) => (x.list_id === l.id ? { ...x, list_id: null } : x)));
    setListId(null); setView("inbox");
    const { error: e } = await supabase.from("lists").delete().eq("id", l.id);
    if (e) { setError(e.message); load(); }
  }
  async function toggle(t: Task) {
    setTasks((all) => all.filter((x) => x.id !== t.id)); // completed tasks leave the open list at once
    const { error: e } = await supabase.from("tasks").update({ done: true, done_at: new Date().toISOString() }).eq("id", t.id);
    if (e) { setError(e.message); load(); }
  }
  async function patch(id: string, p0: Partial<Task>) {
    // Sorting a draft (date, matrix, list, type) takes it out of the Inbox; moving it to "no list" puts it back.
    const p: Partial<Task> = { ...p0 };
    if ("list_id" in p0) p.inbox = p0.list_id === null;
    else if (("due_on" in p0 && p0.due_on) || "quadrant" in p0 || "kind" in p0) p.inbox = false;
    setTasks((all) => all.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const { error: e } = await supabase.from("tasks").update(p).eq("id", id);
    if (e) { setError(e.message); load(); }
  }
  async function restore(t: Task) {
    setDoneTasks((all) => all.filter((x) => x.id !== t.id));
    setTasks((all) => [...all, { ...t, done: false, done_at: null }]);
    const { error: e } = await supabase.from("tasks").update({ done: false, done_at: null }).eq("id", t.id);
    if (e) { setError(e.message); load(); loadDone(); }
  }
  async function duplicate(t: Task) {
    const id = crypto.randomUUID();
    const row = { id, user_id: t.user_id, title: t.title, kind: "oneoff", quadrant: t.quadrant, due_on: t.due_on, due_time: t.due_time,
      notes: t.notes, tags: t.tags, list_id: t.list_id };
    setTasks((a) => [...a, { ...row, done: false, done_at: null, created_at: new Date().toISOString(), rank: 1000000 } as Task]);
    const { error: e } = await supabase.from("tasks").insert(row);
    if (e) { setError(e.message); setTasks((a) => a.filter((x) => x.id !== id)); }
  }
  async function remove(id: string) {
    setSelId(null);
    const imgs = tasks.find((x) => x.id === id)?.images ?? [];
    if (imgs.length) supabase.storage.from("task-images").remove(imgs);
    setTasks((a) => a.filter((x) => x.id !== id));
    setSubs((a) => a.filter((x) => x.task_id !== id));
    const { error: e } = await supabase.from("tasks").delete().eq("id", id);
    if (e) { setError(e.message); load(); }
  }
  async function addSub(taskId: string, title: string, dueOn: string | null = null, dueTime: string | null = null) {
    if (tgId === null) return;
    const id = crypto.randomUUID();
    const position = subs.filter((x) => x.task_id === taskId).length;
    const dates = dueOn ? { due_on: dueOn, due_time: dueTime } : {};
    setSubs((a) => [...a, { id, task_id: taskId, title, done: false, position, ...dates }]);
    const { error: e } = await supabase.from("subtasks").insert({ id, user_id: tgId, task_id: taskId, title, position, ...dates });
    if (e) { setError(e.message); setSubs((a) => a.filter((x) => x.id !== id)); }
  }
  // Drag a row (hold + move; long-press on touch) to reorder it, or drop it into another quadrant.
  function reorderTo(id: string, targetQ: 1 | 2 | 3 | 4, overId: string | null, pos: "b" | "a") {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    const g = tasks.filter((x) => x.quadrant === targetQ && x.id !== id).sort(byRank);
    let idx = overId ? g.findIndex((x) => x.id === overId) + (pos === "a" ? 1 : 0) : 0;
    if (idx < 0) idx = g.length;
    g.splice(idx, 0, t);
    const moved = t.quadrant !== targetQ;
    const changed = g.map((x, k) => ({ id: x.id, rank: k + 1 })).filter((p) => { const o = tasks.find((x) => x.id === p.id)!; return o.rank !== p.rank || (p.id === id && moved); });
    if (changed.length === 0) return;
    setTasks((all) => all.map((x) => { const p = changed.find((c) => c.id === x.id); return p ? { ...x, rank: p.rank, ...(x.id === id && moved ? { quadrant: targetQ, inbox: false } : {}) } : x; }));
    Promise.all(changed.map((p) => supabase.from("tasks").update(p.id === id && moved ? { rank: p.rank, quadrant: targetQ, inbox: false } : { rank: p.rank }).eq("id", p.id))).then((rs) => {
      const bad = rs.find((r) => r.error);
      if (bad?.error) { setError(bad.error.message); load(); }
    });
  }
  function startRowDrag(e: React.PointerEvent<HTMLDivElement>, t: Task) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,input,textarea")) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const touch = e.pointerType === "touch";
    const sx = e.clientX, sy = e.clientY, dx = sx - r.left, dy = sy - r.top;
    let px = sx, py = sy, on = false, over: Over = null, timer: number | undefined, tick: number | undefined;
    let sc: HTMLElement | null = el.parentElement;
    while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
    const calc = () => {
      const hit = document.elementFromPoint(px, py);
      const rowEl = hit?.closest("[data-rid]") as HTMLElement | null;
      const head = hit?.closest("[data-qhead]") as HTMLElement | null;
      if (rowEl && rowEl.dataset.rid !== t.id) { const b = rowEl.getBoundingClientRect(); over = { rid: rowEl.dataset.rid, pos: py < b.top + b.height / 2 ? "b" : "a" }; }
      else if (head) over = { q: Number(head.dataset.qhead) };
      else over = null;
      setRd({ id: t.id, text: t.title, x: px - dx, y: py - dy, w: r.width, over });
    };
    const begin = () => {
      on = true; rowDragging.current = true; document.body.classList.add("dragging-task");
      tick = window.setInterval(() => {
        const box = sc ? sc.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
        const zone = 70;
        const v = py < box.top + zone ? -Math.ceil((box.top + zone - py) / 6) : py > box.bottom - zone ? Math.ceil((py - (box.bottom - zone)) / 6) : 0;
        if (v) { if (sc) sc.scrollTop += v; else window.scrollBy(0, v); }
        calc();
      }, 16);
      calc();
    };
    const block = (ev: TouchEvent) => { if (on) ev.preventDefault(); };
    const move = (ev: PointerEvent) => {
      px = ev.clientX; py = ev.clientY;
      if (!on) { const d = Math.hypot(px - sx, py - sy); if (touch) { if (d > 8) finish(false); } else if (d > 6) begin(); return; }
      calc();
    };
    const finish = (drop: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("touchmove", block);
      window.clearTimeout(timer); window.clearInterval(tick);
      if (on) {
        justDragged.current = true; window.setTimeout(() => { justDragged.current = false; rowDragging.current = false; }, 80);
        document.body.classList.remove("dragging-task");
        const o = over as Over;
        if (drop && o) {
          if (o.rid) { const tt = tasks.find((x) => x.id === o.rid); if (tt) reorderTo(t.id, tt.quadrant, tt.id, o.pos ?? "a"); }
          else if (o.q) reorderTo(t.id, o.q as 1 | 2 | 3 | 4, null, "b");
        }
      }
      setRd(null);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
    window.addEventListener("touchmove", block, { passive: false });
    if (touch) timer = window.setTimeout(begin, 350);
  }
  async function patchSub(id: string, p: Partial<Sub>) {
    setSubs((a) => a.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const { error: e } = await supabase.from("subtasks").update(p).eq("id", id);
    if (e) { setError(e.message); load(); }
  }
  async function reorderSubs(ids: string[]) {
    setSubs((a) => a.map((x) => (ids.includes(x.id) ? { ...x, position: ids.indexOf(x.id) + 1 } : x)));
    const rs = await Promise.all(ids.map((id, i) => supabase.from("subtasks").update({ position: i + 1 }).eq("id", id)));
    const bad = rs.find((r) => r.error);
    if (bad?.error) { setError(bad.error.message); load(); }
  }
  async function delSub(id: string) {
    setSubs((a) => a.filter((x) => x.id !== id));
    const { error: e } = await supabase.from("subtasks").delete().eq("id", id);
    if (e) { setError(e.message); load(); }
  }

  if (owner === "checking") return <div className="center">...</div>;
  if (owner === "denied") return (
    <div className="center"><div className="login-card"><p>Bu ilova faqat egasi uchun. Bu hisob egasi emas.</p>
      <button onClick={() => supabase.auth.signOut()}>Chiqish</button></div></div>
  );

  const cycleTheme = () => { const n = NEXT_THEME[theme]; setTheme(n); setThemeState(n); };

  const doBackup = () => {
    setError("");
    downloadBackup()
      .then((c) => alert(`Zaxira yuklandi: ${c.tasks} vazifa, ${c.subtasks} qism-vazifa, ${c.lists} ro'yxat`))
      .catch((e) => setError(String(e.message ?? e)));
  };

  const doRestore = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      setError("");
      try {
        const d = parseBackup(await f.text());
        const n = (k: string) => d.tables[k]?.length ?? 0;
        const when = new Date(d.exported_at).toLocaleString("uz-UZ");
        if (!confirm(`Zaxira (${when}):\n${n("tasks")} vazifa, ${n("subtasks")} qism-vazifa, ${n("lists")} ro'yxat.\n\nQayta tiklaymi? O'chirilgan yozuvlar qaytadi, o'zgartirilganlari zaxiradagi holatga qaytadi. Zaxiradan keyin qo'shilgan vazifalar o'chmaydi.`)) return;
        await restoreBackup(d);
        await load();
        await loadDone();
        alert("Tiklandi");
      } catch (e) {
        setError(String((e as Error).message ?? e));
      }
    };
    input.click();
  };

  const row = (t: Task, drag = false) => {
    const lst = t.list_id ? lists.find((l) => l.id === t.list_id) : null;
    const hasMeta = t.kind !== "oneoff" || t.tags.length > 0;
    return (
    <div key={t.id} data-rid={drag ? t.id : undefined}
      className={"row" + (t.id === selId ? " sel" : "") + (rd?.id === t.id ? " rdrag" : "") + (rd?.over?.rid === t.id ? (rd.over.pos === "b" ? " drop-b" : " drop-a") : "")}
      onPointerDown={drag ? (e) => startRowDrag(e, t) : undefined}
      onClick={() => { if (!justDragged.current) setSelId(t.id); }}
      onContextMenu={(e) => { e.preventDefault(); if (!rowDragging.current) setCtx({ t, x: e.clientX, y: e.clientY }); }}>
      <button className="check" aria-label="Bajarildi" style={{ borderColor: QUADRANT[t.quadrant].color }}
        onClick={(e) => { e.stopPropagation(); toggle(t); }} />
      <div className="row-body">
        <div className="row-title">{t.title}</div>
        {hasMeta && <div className="row-meta">
          {t.kind !== "oneoff" && <span>{KIND_LABEL[t.kind] ?? t.kind}</span>}
          {t.tags.map((x) => <span key={x} className="tg">#{x}</span>)}
        </div>}
      </div>
      <div className="row-right">
        {(view === "inbox" || view === "all") && plain && <PropChips t={t} lists={lists} compact onPatch={(p) => patch(t.id, p)} />}
        {!listId && lst && <span className="lchip"><i className="dot" style={{ background: lst.color }} />{lst.name}</span>}
        {t.due_on && <span className={"row-date" + (t.due_on < today ? " late" : t.due_on === today ? " tdy" : "")}>{shortDate(t.due_on, t.due_time)}</span>}
      </div>
      <button className="rmore" aria-label="Amallar" onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setCtx({ t, x: r.left, y: r.bottom }); }}>⋯</button>
    </div>
    );
  };
  const subRow = (x: Sub) => {
    const p = tasks.find((t) => t.id === x.task_id);
    if (!p) return null;
    return (
      <div key={"s" + x.id} className="row subrow" onClick={() => setSelId(p.id)}>
        <button className="check" aria-label="Bajarildi" style={{ borderColor: QUADRANT[p.quadrant].color }}
          onClick={(e) => { e.stopPropagation(); patchSub(x.id, { done: true }); }} />
        <div className="row-body">
          <div className="row-title">{x.title}</div>
          <div className="row-meta"><span>↳ {p.kind === "goal" ? "🎯 " : ""}{p.title}</span></div>
        </div>
        <div className="row-right">
          {x.due_on && <span className={"row-date" + (x.due_on < today ? " late" : x.due_on === today ? " tdy" : "")}>{shortDate(x.due_on, x.due_time ?? null)}</span>}
        </div>
      </div>
    );
  };
  const entries = (ts: Task[], ss: Sub[]) => [
    ...ts.map((t) => ({ d: t.due_on ?? "", tm: t.due_time ?? "", node: row(t) })),
    ...ss.map((x) => ({ d: x.due_on ?? "", tm: x.due_time ?? "", node: subRow(x) })),
  ].sort((a, b) => a.d.localeCompare(b.d) || a.tm.localeCompare(b.tm)).map((e) => e.node);
  const doneRow = (t: Task) => (
    <div key={t.id} className="row doner">
      <button className="check on" aria-label="Qaytarish" onClick={() => restore(t)}>✓</button>
      <div className="row-body"><div className="row-title">{t.title}</div>
        <div className="row-meta">{t.due_on && <span>{niceDate(t.due_on, t.due_time)}</span>}{t.tags.map((x) => <span key={x} className="tg">#{x}</span>)}</div></div>
    </div>
  );

  return (
    <div className={"app" + (selected ? " has-sel" : "") + (mode !== "tasks" ? " wide" : "")}>
      {menu && <div className="side-scrim" onClick={() => setMenu(false)} />}
      <nav className="rail" aria-label="Bo'limlar">
        <span className="rail-logo" aria-hidden="true">✓</span>
        {([["tasks", "tasks", "Vazifalar"], ["calendar", "calendar", "Kalendar"], ["matrix", "matrix", "Matritsa"], ["focus", "focus", "Pomodoro"], ["habits", "habits", "Odatlar"], ["countdown", "countdown", "Countdown"]] as const).filter(([m]) => m !== "focus" || SHOW_FOCUS).map(([m, ic, label]) => (
          <button key={m} className={"rail-b" + (mode === m ? " on" : "")} title={label} aria-label={label}
            onClick={() => { setMode(m); setSelId(null); }}><Icon n={ic} size={22} /></button>
        ))}
        <button className="rail-b bk" title="Zaxira (JSON)" aria-label="Zaxira (JSON)" onClick={doBackup}><Icon n="download" size={22} /></button>
        <button className="rail-b rs" title="Zaxiradan tiklash" aria-label="Zaxiradan tiklash" onClick={doRestore}><Icon n="upload" size={22} /></button>
        <button className="rail-b" title={`Tema: ${THEME_LABEL[theme]}`} aria-label="Tema" onClick={cycleTheme}><Icon n={theme === "dark" ? "moon" : theme === "light" ? "sun" : "auto"} size={22} /></button>
        <button className="rail-b out" title="Chiqish" aria-label="Chiqish" onClick={() => supabase.auth.signOut()}><Icon n="out" size={22} /></button>
      </nav>
      <aside className={"side" + (menu ? " open" : "")}>
        <div className="brand"><span className="logo">✓</span><span>Vazifam</span></div>
        <div className="mnav">
          {([["matrix", "Matritsa", "matrix"], ["calendar", "Kalendar", "calendar"], ["focus", "Pomodoro", "focus"], ["habits", "Odatlar", "habits"], ["countdown", "Countdown", "countdown"]] as const).filter(([m]) => m !== "focus" || SHOW_FOCUS).map(([m, label, ic]) => (
            <button key={m} className={"nav" + (mode === m ? " on" : "")} onClick={() => go(() => { setMode(m); setListId(null); setTag(null); })}>
              <span className="lname"><Icon n={ic} />{label}</span></button>
          ))}
          <div className="sec"><span /></div>
        </div>
        {([["today", "Bugun", "today", String(new Date().getDate())], ["late", "Kechikkan", "flag", undefined], ["week", "Keyingi 7 kun", "today", "7"], ["inbox", "Inbox", "inbox", undefined]] as const).filter(([id]) => id !== "late" || counts.late > 0 || view === "late").map(([id, label, ic, lab]) => (
          <button key={id} className={"nav" + (mode === "tasks" && !listId && !tag && view === id ? " on" : "")}
            onClick={() => go(() => { setMode("tasks"); setView(id); setListId(null); setTag(null); })}>
            <span className="lname"><Icon n={ic} label={lab} />{label}</span><span className={"cnt" + (id === "late" ? " red" : "")}>{counts[id] || ""}</span>
          </button>
        ))}
        <div className="sec"><span>RO'YXATLAR</span><button aria-label="Ro'yxat qo'shish" onClick={() => setAddingList(true)}>+</button></div>
        {lists.map((l) => (
          <button key={l.id} className={"nav" + (mode === "tasks" && listId === l.id ? " on" : "")} onClick={() => go(() => { setMode("tasks"); setListId(l.id); setTag(null); })}>
            <span className="lname"><i className="dot" style={{ background: l.color }} />{l.name}</span><span className="cnt">{listCounts.get(l.id) || ""}</span>
          </button>
        ))}
        {addingList && <input className="newlist" autoFocus placeholder="Nomi, Enter" value={newList} onChange={(e) => setNewList(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") createList(); if (e.key === "Escape") { setAddingList(false); setNewList(""); } }} onBlur={createList} />}
        {tagCounts.length > 0 && <div className="sec"><span>TEGLAR</span></div>}
        {tagCounts.map(([x, n]) => (
          <button key={x} className={"nav" + (mode === "tasks" && tag === x ? " on" : "")} onClick={() => go(() => { setMode("tasks"); setTag(x); setListId(null); })}>
            <span>#{x}</span><span className="cnt">{n}</span>
          </button>
        ))}
        <div className="sec"><span /></div>
        <button className={"nav" + (mode === "tasks" && !listId && !tag && view === "all" ? " on" : "")} onClick={() => go(() => { setMode("tasks"); setView("all"); setListId(null); setTag(null); })}>
          <span className="lname"><Icon n="all" />Hammasi</span><span className="cnt">{counts.all || ""}</span></button>
        <button className={"nav" + (isDone ? " on" : "")} onClick={() => go(() => { setMode("tasks"); setView("done"); setListId(null); setTag(null); })}>
          <span className="lname"><Icon n="done" />Bajarilganlar</span></button>
        <button className="nav quiet" onClick={cycleTheme}>Tema: {THEME_LABEL[theme]}</button>
        <button className="nav quiet" onClick={doBackup}>Zaxira (JSON)</button>
        <button className="nav quiet" onClick={doRestore}>Zaxiradan tiklash</button>
        <button className="nav quiet" onClick={() => supabase.auth.signOut()}>Chiqish</button>
      </aside>

      {mode === "matrix" ? <section className="mid wide fit"><MatrixView search={<SearchBox value={q} onChange={setQ} />} tasks={tasks.filter((t) => !t.inbox && match(t))} lists={lists} onCtx={(t, x, y) => setCtx({ t, x, y })} onOpen={setSelId} onToggle={toggle} onPatch={patch}
          onAdd={(raw, q) => add(raw, q)} onMenu={() => setMenu(true)} /></section>
      : mode === "calendar" ? <section className="mid wide"><CalendarView tasks={tasks} subs={subs} onPatchSub={patchSub} onOpen={setSelId} onToggle={toggle} onPatch={patch}
          onAdd={(raw, d) => add(raw, 4, d)} onMenu={() => setMenu(true)} /></section>
      : mode === "focus" ? <section className="mid wide bleed">{tgId !== null && <FocusView userId={tgId} tasks={tasks} onMenu={() => setMenu(true)} />}</section>
      : mode === "habits" ? <section className="mid wide">{tgId !== null && <HabitsView userId={tgId} onMenu={() => setMenu(true)} />}</section>
      : mode === "countdown" ? <section className="mid wide">{tgId !== null && <CountdownView userId={tgId} tasks={tasks} onMenu={() => setMenu(true)} />}</section>
      : (
      <section className="mid">
        <header>
          <button className="menubtn" aria-label="Menyu" onClick={() => setMenu(true)}>☰</button>
          <div className="htext"><h1>{title}</h1><div className="sub">{isDone ? doneTasks.length : visible.length + subsShown.length} ta vazifa{searching ? " topildi" : ""}</div></div>
          {listId && !tag && (() => { const l = lists.find((x) => x.id === listId); return l ? (
            <div className="hact"><button onClick={() => renameList(l)}>Nomi</button><button onClick={() => deleteList(l)}>O'chirish</button></div>) : null; })()}
        </header>
        {!isDone && <div className="desk-add"><QuickAdd onAdd={add} placeholder={"+ " + addHint} /></div>}
        {!isDone && <SearchBox value={q} onChange={setQ} />}
        {error && <div className="err bar">{error}</div>}
        {isDone ? doneGroups().map(([label, ts]) => <div key={label}><div className="grp">{label} <span>{ts.length}</span></div>{ts.map(doneRow)}</div>) : <>
          {searching ? <>{visible.map((t) => row(t))}</>
          : grouped
            ? QUADRANT_ORDER.map((n) => { const g = visible.filter((t) => t.quadrant === n); return g.length > 0 && (
                <div key={n}>
                  <button className={"grp" + (rd?.over?.q === n ? " drop-h" : "")} data-qhead={n} aria-expanded={!folded.has("q" + n)} onClick={() => fold("q" + n)}>
                    <span className={"chev" + (folded.has("q" + n) ? " shut" : "")}>⌄</span>
                    <b className="qn" style={{ background: QUADRANT[n].color }}>{QUADRANT[n].n}</b>{QUADRANT[n].name}<span>{g.length}</span>
                  </button>
                  {!folded.has("q" + n) && g.map((t) => row(t, true))}
                </div>); })
          : (view === "week" || view === "late") && plain
            ? byDay().map(([k, label, ts, ss]) => <div key={k}>{grp("d" + k, label, ts.length + ss.length, view === "late")}{!folded.has("d" + k) && entries(ts, ss)}</div>)
            : <>
                {view === "today" && plain && counts.late > 0 && (
                  <button className="late-banner" onClick={() => { setView("late"); setSelId(null); }}>⚠ {counts.late} ta kechikkan vazifa <span>Ko'rish ›</span></button>)}
                {top3.length > 0 && (
                  <div className="top3"><div className="grp3">⭐ Bugungi {top3.length} ta<span>muddati bugun bo'lganlar, keyin eng muhimlari</span></div>{top3.map((t) => row(t))}</div>)}
                {top3.length > 0 && rest.some((t) => !top3Ids.has(t.id)) && <div className="grp static">Bugun muddatli</div>}
                {entries(rest.filter((t) => !top3Ids.has(t.id)), restSubs)}
              </>}
        </>}
        {!isDone && visible.length === 0 && subsShown.length === 0 && top3.length === 0 && <div className="empty">{searching ? "Hech narsa topilmadi." : view === "late" ? "Kechikkan vazifa yo'q. 👏" : view === "today" && plain ? "Bugunga vazifa yo'q." : view === "inbox" && plain ? "Inbox bo'sh. Xayolingizdagini shu yerga tez yozing, keyin sana, kvadrant, tur yoki ro'yxatga o'tkazasiz." : "Vazifa yo'q. Yuqoridan qo'shing."}</div>}
        {isDone && doneTasks.length === 0 && <div className="empty">Hali bajarilgan vazifa yo'q.</div>}
      </section>
      )}

      {rd && <div className="row-ghost" style={{ left: rd.x, top: rd.y, width: rd.w }}>{rd.text}</div>}
      {ctx && <ContextMenu t={ctx.t} x={ctx.x} y={ctx.y} lists={lists} onClose={() => setCtx(null)}
        onPatch={(p) => patch(ctx.t.id, p)} onSub={() => { setSelId(ctx.t.id); setFocusSub(ctx.t.id); }}
        onDup={() => duplicate(ctx.t)} onDelete={() => confirm("Vazifa o'chirilsinmi?") && remove(ctx.t.id)} />}
      {selected && <Detail key={selected.id} userId={tgId} t={selected} lists={lists} subs={subs.filter((x) => x.task_id === selected.id)} focusSub={focusSub === selected.id}
        onAddSub={(title, d, tm) => addSub(selected.id, title, d, tm)} onPatchSub={patchSub} onDelSub={delSub} onReorderSubs={reorderSubs} onClose={() => setSelId(null)}
        onPatch={(p) => patch(selected.id, p)} onDelete={() => remove(selected.id)} onDone={() => { toggle(selected); setSelId(null); }} />}

      <nav className="tabs">
        <button className={mode === "tasks" ? "on" : ""} onClick={() => { setMode("tasks"); setView("today"); setListId(null); setTag(null); setSelId(null); }}>Bugun{counts.today ? <i>{counts.today}</i> : null}</button>
        <button className={mode === "calendar" ? "on" : ""} onClick={() => { setMode("calendar"); setSelId(null); }}>Kalendar</button>
        <button className={mode === "matrix" ? "on" : ""} onClick={() => { setMode("matrix"); setSelId(null); }}>Matritsa</button>
        <button className={mode === "habits" ? "on" : ""} onClick={() => { setMode("habits"); setSelId(null); }}>Odatlar</button>
        <button className={mode === "focus" || mode === "countdown" ? "on" : ""} onClick={() => setMenu(true)}>Yana</button>
      </nav>
      {mode !== "habits" && mode !== "focus" && mode !== "countdown" && <button className="fab" aria-label="Vazifa qo'shish" onClick={() => setSheet(true)}>+</button>}
      {sheet && <div className="scrim" onClick={() => setSheet(false)}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <QuickAdd sheet autoFocus onAdd={(r, q) => { add(r, q); setSheet(false); }} />
        </div>
      </div>}
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="searchbar">
      <Icon n="search" size={16} />
      <input value={value} placeholder="Qidirish" aria-label="Qidirish" onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onChange("")} />
      {value && <button aria-label="Tozalash" onClick={() => onChange("")}>×</button>}
    </div>
  );
}

function QuickAdd({ onAdd, sheet = false, autoFocus = false, placeholder = "Masalan: ertaga 18:00 soliq to'lovi" }: { onAdd: (raw: string, q: 1 | 2 | 3 | 4) => void; sheet?: boolean; autoFocus?: boolean; placeholder?: string }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState<1 | 2 | 3 | 4>(4);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  const p = parseQuick(text);
  const submit = () => { if (!p.title) return; onAdd(text, q); setText(""); };
  return (
    <div className={sheet ? "qa sheetmode" : "qa"}>
      <div className={sheet ? undefined : "qa-row"}>
        <input ref={ref} value={text} placeholder={placeholder} aria-label="Yangi vazifa" enterKeyHint="send"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
        {!sheet && <button className="qa-go" aria-label="Qo'shish" disabled={!p.title} onClick={submit}>+</button>}
      </div>
      {text && (p.dueOn || p.dueTime) && (
        <div className="chips"><span className="chip hl">{niceDate(p.dueOn, p.dueTime)}</span>
          <span className="hint">Sana matndan tanildi</span></div>
      )}
      {sheet && (
        <div className="qgrid">
          {QUADRANT_ORDER.map((n) => (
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

function PropChips({ t, lists, onPatch, compact = false }: { t: Task; lists: ListRow[]; onPatch: (p: Partial<Task>) => void; compact?: boolean }) {
  const [open, setOpen] = useState<null | "d" | "q" | "l" | "k">(null);
  const list = lists.find((l) => l.id === t.list_id);
  const q = QUADRANT[t.quadrant];
  const toggle = (k: "q" | "l" | "k") => setOpen((v) => (v === k ? null : k));
  const pick = (p: Partial<Task>) => { onPatch(p); setOpen(null); };
  const menu = (items: React.ReactNode) => <><div className="pop-scrim" onClick={() => setOpen(null)} /><div className="pmenu" role="menu">{items}</div></>;
  return (
    <div className={"pchips" + (compact ? " compact" : "")} onClick={(e) => e.stopPropagation()}>
      <button className={"pchip" + (t.due_on ? " has" : "")} aria-label="Sana" title="Sana" onClick={() => setOpen("d")}>
        <Icon n="calendar" size={15} /><span className="lbl">{t.due_on ? niceDate(t.due_on, t.due_time) : "Sana"}</span>
      </button>
      <span className="pc">
        <button className="pchip" aria-label="Muhimlik" title={q.label} onClick={() => toggle("q")}>
          <b className="qn" style={{ background: q.color }}>{q.n}</b><span className="lbl">{q.name}</span>
        </button>
        {open === "q" && menu(QUADRANT_ORDER.map((n) => (
          <button key={n} className={t.quadrant === n ? "on" : ""} onClick={() => pick({ quadrant: n })}>
            <b className="qn" style={{ background: QUADRANT[n].color }}>{QUADRANT[n].n}</b>{QUADRANT[n].name}
          </button>)))}
      </span>
      <span className="pc">
        <button className="pchip" aria-label="Ro'yxat" title="Ro'yxat" onClick={() => toggle("l")}>
          {list ? <i className="dot" style={{ background: list.color }} /> : <Icon n="folder" size={15} />}
          <span className="lbl">{list?.name ?? (t.inbox ? "Inbox" : "Ro'yxat")}</span>
        </button>
        {open === "l" && menu(<>
          <button className={!t.list_id ? "on" : ""} onClick={() => pick({ list_id: null })}><Icon n="inbox" size={15} />Inbox (saralanmagan)</button>
          {lists.map((l) => <button key={l.id} className={t.list_id === l.id ? "on" : ""} onClick={() => pick({ list_id: l.id })}><i className="dot" style={{ background: l.color }} />{l.name}</button>)}
        </>)}
      </span>
      <span className="pc">
        <button className="pchip" aria-label="Tur" title="Tur" onClick={() => toggle("k")}>
          <Icon n="kind" size={15} /><span className="lbl">{KIND_LABEL[t.kind] ?? t.kind}</span>
        </button>
        {open === "k" && menu(KIND_OPTIONS.map(([k, label]) => <button key={k} className={t.kind === k ? "on" : ""} onClick={() => pick({ kind: k })}>{label}</button>))}
      </span>
      {open === "d" && <DatePicker dueOn={t.due_on} dueTime={t.due_time} onClose={() => setOpen(null)} onApply={(d, tm) => onPatch({ due_on: d, due_time: tm })} />}
    </div>
  );
}

function useGrow(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const e = ref.current; if (e) { e.style.height = "auto"; e.style.height = e.scrollHeight + "px"; } }, [value]);
  return ref;
}

function Detail({ userId, t, lists, subs, focusSub, onClose, onPatch, onDelete, onDone, onAddSub, onPatchSub, onDelSub, onReorderSubs }: {
  userId: number | null; t: Task; lists: ListRow[]; subs: Sub[]; focusSub: boolean; onClose: () => void; onPatch: (p: Partial<Task>) => void; onDelete: () => void; onDone: () => void;
  onAddSub: (title: string, dueOn: string | null, dueTime: string | null) => void; onPatchSub: (id: string, p: Partial<Sub>) => void; onDelSub: (id: string) => void; onReorderSubs: (ids: string[]) => void;
}) {
  const [title, setTitle] = useState(t.title);
  const titleRef = useGrow(title);
  const imgs = useTaskImages(userId, t.id, t.images ?? [], (images) => onPatch({ images }));
  const color = QUADRANT[t.quadrant].color;
  return (
    <aside className="detail" onPaste={(e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); imgs.upload(f); } }}>
      <div className="d-top">
        <button className="back" onClick={onClose} aria-label="Orqaga">←</button>
        <button className="dcheck" style={{ borderColor: color }} aria-label="Bajarildi" onClick={onDone} />
        <span className="d-state">{t.inbox ? "Inbox · saralanmagan" : t.kind === "goal" ? "🎯 Maqsad" : ""}</span>
        <button className="trash" aria-label="Vazifani o'chirish" title="O'chirish" onClick={() => confirm("Vazifa o'chirilsinmi?") && onDelete()}><Icon n="trash" size={18} /></button>
      </div>
      <div className="d-body">
        <textarea ref={titleRef} className="d-title" rows={1} value={title} aria-label="Nomi" onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          onBlur={() => { const v = title.trim(); if (!v) setTitle(t.title); else if (v !== t.title) onPatch({ title: v.slice(0, 200) }); }} />
        <PropChips t={t} lists={lists} onPatch={onPatch} />
        <BlocksEditor value={t.notes ?? ""} onSave={(v) => onPatch({ notes: v || null })} />
        {userId !== null && <ImageStrip paths={t.images ?? []} imgs={imgs} />}
        <Subtasks items={[...subs].sort((a, b) => a.position - b.position)} goal={t.kind === "goal"} autoFocus={focusSub} onAdd={onAddSub} onPatch={onPatchSub} onDel={onDelSub} onReorder={onReorderSubs} />
        <TagsField tags={t.tags} onChange={(tags) => onPatch({ tags })} />
      </div>
    </aside>
  );
}

function ContextMenu({ t, x, y, lists, onClose, onPatch, onSub, onDup, onDelete }: {
  t: Task; x: number; y: number; lists: ListRow[]; onClose: () => void; onPatch: (p: Partial<Task>) => void;
  onSub: () => void; onDup: () => void; onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [moving, setMoving] = useState(false);
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [x, y, moving]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const day = (n: number | null) => () => { onPatch({ due_on: n === null ? null : ymd(addDays(new Date(), n)), ...(n === null ? { due_time: null } : {}) }); onClose(); };
  const act = (fn: () => void) => () => { fn(); onClose(); };
  return (
    <div className="ctx-scrim" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div className="ctx" ref={ref} style={pos} role="menu" onClick={(e) => e.stopPropagation()}>
        <div className="ctx-h">Sana</div>
        <div className="ctx-row">
          <button onClick={day(0)}>Bugun</button><button onClick={day(1)}>Ertaga</button>
          <button onClick={day(7)}>+7 kun</button><button onClick={day(null)}>Sanasiz</button>
        </div>
        <div className="ctx-h">Muhimlik</div>
        <div className="ctx-row flags">
          {QUADRANT_ORDER.map((n) => (
            <button key={n} className={t.quadrant === n ? "on" : ""} aria-label={QUADRANT[n].label} title={QUADRANT[n].label} onClick={act(() => onPatch({ quadrant: n }))}>
              <i style={{ background: QUADRANT[n].color }} />{QUADRANT[n].n}
            </button>
          ))}
        </div>
        <button className="ctx-i" onClick={act(onSub)}>Ichki vazifa qo'shish</button>
        <button className="ctx-i" onClick={() => setMoving((v) => !v)}>Ro'yxatga ko'chirish<span>{moving ? "▾" : "▸"}</span></button>
        {moving && <div className="ctx-sub">
          <button className={!t.list_id ? "on" : ""} onClick={act(() => onPatch({ list_id: null }))}>Kirish</button>
          {lists.map((l) => <button key={l.id} className={t.list_id === l.id ? "on" : ""} onClick={act(() => onPatch({ list_id: l.id }))}><i className="dot" style={{ background: l.color }} />{l.name}</button>)}
        </div>}
        <button className="ctx-i" onClick={act(onDup)}>Nusxa olish</button>
        <button className="ctx-i danger-t" onClick={act(onDelete)}>O'chirish</button>
      </div>
    </div>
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
    <div className="tagsrow">
      <div className="taglist">
        {tags.map((x) => <span key={x} className="chip">#{x}<button aria-label={`${x} tegini olib tashlash`} onClick={() => onChange(tags.filter((y) => y !== x))}>×</button></span>)}
        <input className="taginput" value={v} placeholder="teg qo'shish" aria-label="Yangi teg" onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
      </div>
    </div>
  );
}

function Subtasks({ items, goal = false, autoFocus = false, onAdd, onPatch, onDel, onReorder }: {
  items: Sub[]; goal?: boolean; autoFocus?: boolean; onAdd: (title: string, dueOn: string | null, dueTime: string | null) => void;
  onPatch: (id: string, p: Partial<Sub>) => void; onDel: (id: string) => void; onReorder: (ids: string[]) => void;
}) {
  const [v, setV] = useState("");
  const [drag, setDrag] = useState<{ id: string; over: string | null; pos: "b" | "a" } | null>(null);
  const dr = useRef<typeof drag>(null);
  const startDrag = (e: React.PointerEvent, id: string) => {
    e.preventDefault();
    dr.current = { id, over: null, pos: "a" }; setDrag(dr.current);
    const move = (ev: PointerEvent) => {
      const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-sid]") as HTMLElement | null;
      if (hit && hit.dataset.sid !== id) { const b = hit.getBoundingClientRect(); dr.current = { id, over: hit.dataset.sid!, pos: ev.clientY < b.top + b.height / 2 ? "b" : "a" }; }
      else dr.current = { id, over: null, pos: "a" };
      setDrag(dr.current);
    };
    const end = (ok: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      const d = dr.current; dr.current = null; setDrag(null);
      if (!ok || !d?.over) return;
      const ids = items.map((x) => x.id).filter((x) => x !== id);
      ids.splice(ids.indexOf(d.over) + (d.pos === "a" ? 1 : 0), 0, id);
      if (ids.join() !== items.map((x) => x.id).join()) onReorder(ids);
    };
    const up = () => end(true); const cancel = () => end(false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  };
  const addRef = useRef<HTMLInputElement>(null);
  const done = items.filter((x) => x.done).length;
  const add = () => {
    const raw = v.trim();
    setV("");
    if (!raw) return;
    const p = parseQuick(raw);
    onAdd((p.title || raw).slice(0, 200), p.dueOn, p.dueTime);
  };
  return (
    <div className="subs">
      {items.length > 0 && <div className="subs-h">{goal ? "Maqsad qadamlari" : "Ichki vazifalar"} · {done}/{items.length}</div>}
      {items.map((x) => <SubRow key={x.id} s={x} onPatch={(p) => onPatch(x.id, p)} onDel={() => onDel(x.id)} onEnter={() => addRef.current?.focus()}
        grip={(e) => startDrag(e, x.id)} cls={drag?.id === x.id ? " sdrag" : drag?.over === x.id ? (drag.pos === "b" ? " drop-b" : " drop-a") : ""} />)}
      <div className="sub-row add">
        <Icon n="plus" size={16} />
        <input ref={addRef} className="sub-in addin" autoFocus={autoFocus} value={v} aria-label="Yangi ichki vazifa"
          placeholder={goal ? "Qadam qo'shing, masalan: juma 18:00 hisobot" : "Ichki vazifa qo'shish"}
          onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
      </div>
    </div>
  );
}

function SubRow({ s, onPatch, onDel, onEnter, grip, cls }: { s: Sub; onPatch: (p: Partial<Sub>) => void; onDel: () => void; onEnter: () => void; grip: (e: React.PointerEvent) => void; cls: string }) {
  const [v, setV] = useState(s.title);
  const [pickDate, setPickDate] = useState(false);
  const save = () => { const t = v.trim().slice(0, 200); if (!t) setV(s.title); else if (t !== s.title) onPatch({ title: t }); };
  const today = ymd(new Date());
  return (
    <div data-sid={s.id} className={"sub-row" + (s.done ? " done" : "") + cls}>
      <button className="sgrip" aria-label="Surish" title="Surib tartiblash" onPointerDown={grip}>⋮⋮</button>
      <button className={"sbox" + (s.done ? " on" : "")} aria-label={s.done ? "Qaytarish" : "Bajarildi"} onClick={() => onPatch({ done: !s.done })}>{s.done ? "✓" : ""}</button>
      <input className="sub-in" value={v} aria-label="Ichki vazifa nomi" onChange={(e) => setV(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === "Enter") { save(); onEnter(); } else if (e.key === "Backspace" && v === "") onDel(); }} />
      <button className={"sdate" + (s.due_on ? " has" : "") + (s.due_on && s.due_on < today && !s.done ? " late" : "")} aria-label="Muddat" title="Muddat" onClick={() => setPickDate(true)}>
        <Icon n="calendar" size={14} />{s.due_on && <span>{shortDate(s.due_on, s.due_time ?? null)}</span>}
      </button>
      <button className="sdel" aria-label="O'chirish" onClick={onDel}>×</button>
      {pickDate && <DatePicker dueOn={s.due_on ?? null} dueTime={s.due_time ?? null} onClose={() => setPickDate(false)} onApply={(d, tm) => onPatch({ due_on: d, due_time: tm })} />}
    </div>
  );
}
