import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { Sub } from "./types.ts";
import { MAX_LVL, moveBlock, olNumber, parseBlocks, type BType } from "./blocktext.ts";
import { parseQuick, shortDate, ymd } from "./parse.ts";
import DatePicker from "./DatePicker.tsx";
import { Icon, Tri } from "./Icons.tsx";

export type SubFields = { title: string; kind: BType; lvl: number; due_on?: string | null; due_time?: string | null };

const TOOLS: [BType, string, string][] = [["todo", "☑", "Checklist (ichki vazifa)"], ["h", "H", "Sarlavha"], ["ul", "•", "Ro'yxat"], ["ol", "1.", "Raqamli ro'yxat"], ["tg", "▶", "Toggle (yig'iladigan)"], ["p", "T", "Oddiy matn"]];
const kindOf = (x: Sub): BType => x.kind ?? "todo";
const lvlOf = (x: Sub) => x.lvl ?? 0;

type RowProps = {
  s: Sub; k: BType; n: number; open: boolean; cls: string; setRef: (el: HTMLTextAreaElement | null) => void;
  onDraft: (v: string) => void; onSave: (v: string) => void; onEnter: (keep: string, rest: string) => void; onBack: (v: string) => void;
  onTab: (d: number) => void; onNav: (d: -1 | 1) => boolean; onConvert: (k: BType, text: string, done?: boolean) => void; onPaste: (text: string) => void;
  onToggleDone: () => void; onFold: () => void; onDel: () => void; onFocus: () => void; onDate: (d: string | null, tm: string | null) => void;
  grip: (e: React.PointerEvent) => void;
};

function BRow(p: RowProps) {
  const { s, k } = p;
  const [v, setV] = useState(s.title);
  const [pickDate, setPickDate] = useState(false);
  const last = useRef(s.title);
  if (last.current !== s.title) { last.current = s.title; setV(s.title); }
  const today = ymd(new Date());
  const conv = (kind: BType, text: string, done?: boolean) => { setV(text); p.onDraft(text); p.onConvert(kind, text, done); };
  const change = (raw: string) => {
    const val = raw.replace(/\n/g, " ");
    let m: RegExpExecArray | null;
    if (k === "todo" || k === "p") {
      if (/^# /.test(val)) return conv("h", val.slice(2));
      if (/^> /.test(val)) return conv("tg", val.slice(2));
      if (/^[-*] /.test(val)) return conv("ul", val.slice(2));
      if ((m = /^\d+\. /.exec(val))) return conv("ol", val.slice(m[0].length));
    }
    if ((k === "p" || k === "ul") && (m = /^\[([ xX]?)\] /.exec(val))) return conv("todo", val.slice(m[0].length), m[1].toLowerCase() === "x");
    setV(val); p.onDraft(val);
  };
  const key = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget, a = el.selectionStart, b = el.selectionEnd;
    if (e.key === "Tab") { e.preventDefault(); p.onSave(v); p.onTab(e.shiftKey ? -1 : 1); }
    else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); p.onEnter(v.slice(0, a), v.slice(b)); }
    else if (e.key === "Backspace" && a === 0 && b === 0) { e.preventDefault(); p.onBack(v); }
    else if (e.key === "ArrowUp" && a === 0) { if (p.onNav(-1)) e.preventDefault(); }
    else if (e.key === "ArrowDown" && a === v.length) { if (p.onNav(1)) e.preventDefault(); }
  };
  const late = s.due_on && s.due_on < today && !s.done;
  return (
    <div data-sid={s.id} className={"sblk k-" + k + (s.done ? " done" : "") + p.cls} style={lvlOf(s) ? { paddingLeft: 4 + lvlOf(s) * 22 } : undefined}>
      <button className="sgrip" aria-label="Surish" title="Surib tartiblash" onPointerDown={p.grip}>⋮⋮</button>
      {k === "todo" && <button className={"sbox" + (s.done ? " on" : "")} aria-label={s.done ? "Qaytarish" : "Bajarildi"} onClick={p.onToggleDone}>{s.done ? "✓" : ""}</button>}
      {k === "ul" && <span className="bm">•</span>}
      {k === "ol" && <span className="bm">{p.n}.</span>}
      {k === "tg" && <button className={"tgl" + (p.open ? " open" : "")} aria-label={p.open ? "Yig'ish" : "Ochish"} onClick={p.onFold}><Tri /></button>}
      <textarea ref={p.setRef} rows={1} value={v} aria-label="Ichki vazifa" onFocus={p.onFocus}
        onChange={(e) => change(e.target.value)} onKeyDown={key} onBlur={() => v !== s.title && p.onSave(v.slice(0, 200))}
        onPaste={(e) => { const t = e.clipboardData.getData("text/plain"); if (t.includes("\n")) { e.preventDefault(); p.onPaste(t); } }} />
      {k === "todo" && (
        <button className={"sdate" + (s.due_on ? " has" : "") + (late ? " late" : "")} aria-label="Muddat" title="Muddat" onClick={() => setPickDate(true)}>
          <Icon n="calendar" size={14} />{s.due_on && <span>{shortDate(s.due_on, s.due_time ?? null)}</span>}
        </button>
      )}
      <button className="sdel" aria-label="O'chirish" onClick={p.onDel}>×</button>
      {pickDate && <DatePicker dueOn={s.due_on ?? null} dueTime={s.due_time ?? null} onClose={() => setPickDate(false)} onApply={(d, tm) => p.onDate(d, tm)} />}
    </div>
  );
}

export default function SubBlocks({ items, goal = false, autoFocus = false, onInsert, onPatch, onDel, onReorder }: {
  items: Sub[]; goal?: boolean; autoFocus?: boolean;
  onInsert: (afterId: string | null, f: SubFields) => string;
  onPatch: (id: string, p: Partial<Sub>) => void; onDel: (id: string) => void; onReorder: (ids: string[]) => void;
}) {
  const [v, setV] = useState("");
  const [cur, setCur] = useState<string | null>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ id: string; over: string | null; pos: "b" | "a" } | null>(null);
  const dr = useRef<typeof drag>(null);
  const refs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const drafts = useRef<Record<string, string>>({});
  const want = useRef<{ id: string; at: number | "end" } | null>(null);
  const addRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    Object.values(refs.current).forEach((el) => { if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } });
    const w = want.current;
    if (!w) return;
    const el = refs.current[w.id];
    if (!el) return; // the new row has not been rendered yet
    want.current = null;
    el.focus(); const p = w.at === "end" ? el.value.length : w.at; el.setSelectionRange(p, p);
  });

  const bs = items.map((x) => ({ id: x.id, t: kindOf(x), text: x.title, lvl: lvlOf(x) }));
  const hidden: boolean[] = [];
  let hideBelow: number | null = null;
  items.forEach((x) => {
    if (hideBelow !== null && lvlOf(x) > hideBelow) { hidden.push(true); return; }
    hideBelow = null; hidden.push(false);
    if (kindOf(x) === "tg" && closed.has(x.id)) hideBelow = lvlOf(x);
  });
  const todos = items.filter((x) => kindOf(x) === "todo");
  const done = todos.filter((x) => x.done).length;
  const idx = (id: string) => items.findIndex((x) => x.id === id);
  const textOf = (s: Sub) => drafts.current[s.id] ?? s.title;
  const setTitle = (id: string, t: string) => { drafts.current[id] = t; onPatch(id, { title: t }); };
  const setKind = (id: string, k: BType) => onPatch(id, { kind: k, ...(k === "todo" ? {} : { due_on: null, due_time: null, done: false }) });
  const reopen = (id: string) => setClosed((s) => { if (!s.has(id)) return s; const n = new Set(s); n.delete(id); return n; });
  const shift = (id: string, d: number) => { const i = idx(id), s = items[i]; const l = Math.max(0, Math.min(i === 0 ? 0 : MAX_LVL, lvlOf(s) + d)); if (l !== lvlOf(s)) onPatch(id, { lvl: l }); };

  function enter(id: string, keep: string, rest: string) {
    const s = items[idx(id)], k = kindOf(s), text = keep + rest;
    if (text === "") {
      if (lvlOf(s) > 0) shift(id, -1); else if (k !== "p") setKind(id, "p");
      return;
    }
    if (keep !== s.title) setTitle(id, keep);
    const tg = k === "tg";
    const nk: BType = tg || k === "h" ? "p" : k;
    const nid = onInsert(id, { title: rest, kind: nk, lvl: tg ? Math.min(MAX_LVL, lvlOf(s) + 1) : lvlOf(s) });
    if (tg) reopen(id);
    want.current = { id: nid, at: 0 };
  }
  function back(id: string, val: string) {
    const i = idx(id), s = items[i], k = kindOf(s);
    if (k !== "p") { setKind(id, "p"); if (val !== s.title) setTitle(id, val); return; }
    if (lvlOf(s) > 0) { shift(id, -1); return; }
    let j = i - 1; while (j >= 0 && hidden[j]) j--;
    if (j < 0) return;
    const prev = items[j], pt = textOf(prev);
    setTitle(prev.id, (pt + val).slice(0, 200));
    want.current = { id: prev.id, at: pt.length };
    onDel(id);
  }
  function nav(id: string, d: -1 | 1): boolean {
    let j = idx(id) + d;
    while (j >= 0 && j < items.length && hidden[j]) j += d;
    if (j < 0 || j >= items.length) return false;
    const el = refs.current[items[j].id];
    if (!el) return false;
    el.focus(); const p = d < 0 ? el.value.length : 0; el.setSelectionRange(p, p);
    return true;
  }
  function convert(id: string, k: BType, text: string, dn?: boolean) {
    drafts.current[id] = text;
    onPatch(id, { kind: k, title: text, ...(k === "todo" ? { done: dn ?? false } : { due_on: null, due_time: null, done: false }) });
    want.current = { id, at: 0 };
  }
  function paste(id: string, text: string) {
    const lines = parseBlocks(text.replace(/\r/g, "")).filter((b) => b.text.trim() !== "");
    if (!lines.length) return;
    let after = id;
    const empty = textOf(items[idx(id)]).trim() === "";
    lines.forEach((b, n) => {
      const f: SubFields = { title: b.text.slice(0, 200), kind: b.t === "p" ? "todo" : b.t, lvl: b.lvl };
      if (n === 0 && empty) { drafts.current[id] = f.title; onPatch(id, { title: f.title, kind: f.kind, lvl: f.lvl }); } else after = onInsert(after, f);
    });
  }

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
      const mv = moveBlock(items.map((x) => ({ id: x.id, lvl: lvlOf(x), tg: kindOf(x) === "tg" })), id, d.over, d.pos === "a", closed);
      if (!mv) return;
      Object.entries(mv.lvls).forEach(([sid, l]) => onPatch(sid, { lvl: l }));
      if (mv.ids.join() !== items.map((x) => x.id).join()) onReorder(mv.ids);
    };
    const up = () => end(true); const cancel = () => end(false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  };

  const add = () => {
    const raw = v.trim();
    setV("");
    if (!raw) return;
    const b = parseBlocks(raw)[0];
    const kind: BType = b.t === "p" ? "todo" : b.t;
    const text = b.t === "p" ? raw : b.text;
    const q = kind === "todo" ? parseQuick(text) : null;
    onInsert(null, { title: (q?.title || text).slice(0, 200), kind, lvl: 0, due_on: q?.dueOn ?? null, due_time: q?.dueTime ?? null });
  };

  const curSub = items.find((x) => x.id === cur);
  return (
    <div className="subs" onBlur={(e) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      items.forEach((x) => { if (textOf(x).trim() === "") onDel(x.id); }); // empty blocks are not kept
    }}>
      {todos.length > 0 && <div className="subs-h">{goal ? "Maqsad qadamlari" : "Ichki vazifalar"} · {done}/{todos.length}</div>}
      {items.map((x, i) => hidden[i] ? null : (
        <Fragment key={x.id}>
        <BRow s={x} k={kindOf(x)} n={olNumber(bs, i)} open={!closed.has(x.id)}
          cls={drag?.id === x.id ? " sdrag" : drag?.over === x.id ? (drag.pos === "b" ? " drop-b" : " drop-a") : ""}
          setRef={(el) => { refs.current[x.id] = el; }}
          onDraft={(t) => { drafts.current[x.id] = t; }}
          onSave={(t) => { drafts.current[x.id] = t; onPatch(x.id, { title: t }); }}
          onEnter={(a, b) => enter(x.id, a, b)} onBack={(t) => back(x.id, t)} onTab={(d) => shift(x.id, d)} onNav={(d) => nav(x.id, d)}
          onConvert={(k, t, dn) => convert(x.id, k, t, dn)} onPaste={(t) => paste(x.id, t)}
          onToggleDone={() => onPatch(x.id, { done: !x.done })}
          onFold={() => setClosed((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}
          onDel={() => onDel(x.id)} onFocus={() => setCur(x.id)} onDate={(d, tm) => onPatch(x.id, { due_on: d, due_time: tm })}
          grip={(e) => startDrag(e, x.id)} />
        {kindOf(x) === "tg" && !closed.has(x.id) && (i === items.length - 1 || lvlOf(items[i + 1]) <= lvlOf(x)) && (
          <button className="tg-empty" style={{ marginLeft: 4 + (lvlOf(x) + 1) * 22 + 22 }} onMouseDown={(e) => e.preventDefault()}
            onClick={() => { const nid = onInsert(x.id, { title: "", kind: "p", lvl: Math.min(MAX_LVL, lvlOf(x) + 1) }); want.current = { id: nid, at: 0 }; }}>
            Bo'sh toggle. Ichiga yozish uchun bosing
          </button>
        )}
        </Fragment>
      ))}
      <div className="sblk add">
        <Icon n="plus" size={16} />
        <input ref={addRef} className="sub-in addin" autoFocus={autoFocus} value={v} aria-label="Yangi ichki vazifa"
          placeholder={goal ? "Qadam qo'shing, masalan: juma 18:00 hisobot" : "Ichki vazifa qo'shish  ( # sarlavha  - ro'yxat  > toggle )"}
          onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
      </div>
      {items.length > 0 && (
        <div className="blk-tools" role="toolbar" aria-label="Blok turi">
          {TOOLS.map(([t, label, title]) => (
            <button key={t} disabled={!curSub} className={curSub && kindOf(curSub) === t ? "on" : ""} title={title} aria-label={title}
              onMouseDown={(e) => e.preventDefault()} onClick={() => curSub && setKind(curSub.id, kindOf(curSub) === t && t !== "todo" ? "p" : t)}>{label}</button>
          ))}
          <button disabled={!curSub} title="Ichkariga (Tab)" aria-label="Ichkariga" onMouseDown={(e) => e.preventDefault()} onClick={() => curSub && shift(curSub.id, 1)}>→</button>
          <button disabled={!curSub} title="Tashqariga (Shift+Tab)" aria-label="Tashqariga" onMouseDown={(e) => e.preventDefault()} onClick={() => curSub && shift(curSub.id, -1)}>←</button>
        </div>
      )}
    </div>
  );
}
