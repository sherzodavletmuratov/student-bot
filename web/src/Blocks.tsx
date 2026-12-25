import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Tri } from "./Icons.tsx";
import { MAX_LVL, olNumber, parseBlocks, serializeBlocks, type BType, type Block } from "./blocktext.ts";

let seq = 0;
const nid = () => `e${++seq}`;

const TOOLS: [BType, string, string][] = [["p", "T", "Oddiy matn"], ["h", "H", "Sarlavha"], ["ul", "•", "Ro'yxat"], ["ol", "1.", "Raqamli ro'yxat"], ["todo", "☑", "Checklist"], ["tg", "▶", "Toggle (yig'iladigan)"]];

export default function BlocksEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [blocks, setBlocks] = useState<Block[]>(() => parseBlocks(value));
  const [cur, setCur] = useState(0);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const refs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const want = useRef<{ id: string; at: number | "end" } | null>(null);
  const saved = useRef(value);
  const latest = useRef(value);
  const cb = useRef(onSave);
  cb.current = onSave;
  latest.current = serializeBlocks(blocks);

  const flush = () => {
    const v = latest.current;
    if (v === saved.current) return;
    saved.current = v;
    cb.current(v);
  };
  useEffect(() => {
    const id = window.setTimeout(flush, 700);
    return () => window.clearTimeout(id);
  }, [blocks]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => flush, []); // save what is typed when the task is closed

  useLayoutEffect(() => {
    Object.values(refs.current).forEach((el) => { if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } });
    const w = want.current;
    if (!w) return;
    want.current = null;
    const el = refs.current[w.id];
    if (el) { el.focus(); const p = w.at === "end" ? el.value.length : w.at; el.setSelectionRange(p, p); }
  });

  const patchAt = (i: number, p: Partial<Block>) => setBlocks((a) => a.map((b, k) => (k === i ? { ...b, ...p } : b)));
  const setType = (i: number, t: BType) => setBlocks((a) => a.map((b, k) => (k === i ? { ...b, t: b.t === t ? "p" : t, done: t === "todo" ? b.done ?? false : undefined } : b)));
  const shift = (i: number, d: number) => setBlocks((a) => a.map((b, k) => (k === i ? { ...b, lvl: Math.max(0, Math.min(i === 0 ? 0 : MAX_LVL, b.lvl + d)) } : b)));
  const reopen = (id: string) => setClosed((s) => { if (!s.has(id)) return s; const n = new Set(s); n.delete(id); return n; });

  function onChange(i: number, v: string) {
    const b = blocks[i];
    const conv = (t: BType, cut: number, extra: Partial<Block> = {}) => setBlocks((a) => a.map((x, k) => (k === i ? { ...x, t, text: v.slice(cut), ...extra } : x)));
    let m: RegExpExecArray | null;
    if (b.t === "p") {
      if (/^# /.test(v)) return conv("h", 2);
      if (/^> /.test(v)) return conv("tg", 2);
      if (/^[-*] /.test(v)) return conv("ul", 2);
      if ((m = /^\d+\. /.exec(v))) return conv("ol", m[0].length);
    }
    if ((b.t === "p" || b.t === "ul") && (m = /^\[([ xX]?)\] /.exec(v))) return conv("todo", m[0].length, { done: m[1].toLowerCase() === "x" });
    patchAt(i, { text: v.replace(/\n/g, " ") });
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>, i: number) {
    const b = blocks[i];
    const el = e.currentTarget;
    const pos = el.selectionStart;
    if (e.key === "Tab") {
      e.preventDefault();
      shift(i, e.shiftKey ? -1 : 1);
    } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (b.text === "" && b.t !== "p") { if (b.lvl > 0) shift(i, -1); else setType(i, b.t); return; }
      if (b.text === "" && b.lvl > 0) { shift(i, -1); return; }
      const keep = b.text.slice(0, pos), rest = b.text.slice(el.selectionEnd);
      const isTg = b.t === "tg";
      const nb: Block = { id: nid(), lvl: isTg ? Math.min(MAX_LVL, b.lvl + 1) : b.lvl, t: b.t === "h" || b.t === "p" || isTg ? "p" : b.t, text: rest, ...(b.t === "todo" ? { done: false } : {}) };
      if (isTg) reopen(b.id);
      setBlocks((a) => [...a.slice(0, i), { ...b, text: keep }, nb, ...a.slice(i + 1)]);
      want.current = { id: nb.id, at: 0 };
    } else if (e.key === "Backspace" && pos === 0 && el.selectionEnd === 0) {
      if (b.t !== "p") { e.preventDefault(); setType(i, b.t); }
      else if (b.lvl > 0) { e.preventDefault(); shift(i, -1); }
      else if (i > 0) {
        e.preventDefault();
        const prev = blocks[i - 1];
        want.current = { id: prev.id, at: prev.text.length };
        setBlocks((a) => [...a.slice(0, i - 1), { ...prev, text: prev.text + b.text }, ...a.slice(i + 1)]);
      }
    } else if (e.key === "ArrowUp" && pos === 0) {
      let j = i - 1; while (j >= 0 && !visible(j)) j--;
      if (j >= 0) { e.preventDefault(); want.current = { id: blocks[j].id, at: "end" }; setBlocks((a) => [...a]); }
    } else if (e.key === "ArrowDown" && pos === b.text.length) {
      let j = i + 1; while (j < blocks.length && !visible(j)) j++;
      if (j < blocks.length) { e.preventDefault(); want.current = { id: blocks[j].id, at: 0 }; setBlocks((a) => [...a]); }
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>, i: number) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\n")) return;
    e.preventDefault();
    const add = parseBlocks(text.replace(/\r/g, ""));
    setBlocks((a) => (a[i].text === "" ? [...a.slice(0, i), ...add, ...a.slice(i + 1)] : [...a.slice(0, i + 1), ...add, ...a.slice(i + 1)]));
  }

  // A block is hidden while any toggle above it (with a smaller indent) is folded.
  const hiddenFlags = (() => {
    const out: boolean[] = [];
    let hideBelow: number | null = null;
    blocks.forEach((b) => {
      if (hideBelow !== null && b.lvl > hideBelow) { out.push(true); return; }
      hideBelow = null;
      out.push(false);
      if (b.t === "tg" && closed.has(b.id)) hideBelow = b.lvl;
    });
    return out;
  })();
  const visible = (j: number) => !hiddenFlags[j];

  return (
    <div className="blocks" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) flush(); }}>
      {blocks.map((b, i) => hiddenFlags[i] ? null : (
        <Fragment key={b.id}>
        <div className={"blk blk-" + b.t + (b.done ? " done" : "")} style={b.lvl ? { paddingLeft: b.lvl * 22 } : undefined}>
          {b.t === "ul" && <span className="bm">•</span>}
          {b.t === "ol" && <span className="bm">{olNumber(blocks, i)}.</span>}
          {b.t === "tg" && <button className={"tgl" + (closed.has(b.id) ? "" : " open")} aria-label={closed.has(b.id) ? "Ochish" : "Yig'ish"}
            onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n; })}><Tri /></button>}
          {b.t === "todo" && <button className={"sbox" + (b.done ? " on" : "")} aria-label={b.done ? "Qaytarish" : "Bajarildi"} onClick={() => patchAt(i, { done: !b.done })}>{b.done ? "✓" : ""}</button>}
          <textarea ref={(el) => { refs.current[b.id] = el; }} rows={1} value={b.text} aria-label="Izoh" onFocus={() => setCur(i)}
            placeholder={blocks.length === 1 && !b.text ? "Izoh yozing. # sarlavha, - ro'yxat, 1. raqamli, [] checklist, > toggle" : undefined}
            onChange={(e) => onChange(i, e.target.value)} onKeyDown={(e) => onKey(e, i)} onPaste={(e) => onPaste(e, i)} />
        </div>
        {b.t === "tg" && !closed.has(b.id) && (i === blocks.length - 1 || blocks[i + 1].lvl <= b.lvl) && (
          <button className="tg-empty" style={{ marginLeft: (b.lvl + 1) * 22 + 22 }} onMouseDown={(e) => e.preventDefault()}
            onClick={() => { const nb: Block = { id: nid(), t: "p", text: "", lvl: Math.min(MAX_LVL, b.lvl + 1) }; want.current = { id: nb.id, at: 0 }; setBlocks((a) => [...a.slice(0, i + 1), nb, ...a.slice(i + 1)]); }}>
            Bo'sh toggle. Ichiga yozish uchun bosing
          </button>
        )}
        </Fragment>
      ))}
      <div className="blk-tools" role="toolbar" aria-label="Blok turi">
        {TOOLS.map(([t, label, title]) => (
          <button key={t} className={blocks[cur]?.t === t ? "on" : ""} title={title} aria-label={title}
            onMouseDown={(e) => e.preventDefault()} onClick={() => { if (t === "p") { if (blocks[cur]?.t !== "p") setType(cur, blocks[cur].t); } else setType(cur, t); }}>{label}</button>
        ))}
        <button title="Ichkariga (Tab)" aria-label="Ichkariga" onMouseDown={(e) => e.preventDefault()} onClick={() => shift(cur, 1)}>→</button>
        <button title="Tashqariga (Shift+Tab)" aria-label="Tashqariga" onMouseDown={(e) => e.preventDefault()} onClick={() => shift(cur, -1)}>←</button>
      </div>
    </div>
  );
}
