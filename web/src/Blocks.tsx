import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { parseBlocks, serializeBlocks, type BType, type Block } from "./blocktext.ts";

let seq = 0;
const nid = () => `e${++seq}`;

const TOOLS: [BType, string, string][] = [["p", "T", "Oddiy matn"], ["h", "H", "Sarlavha"], ["ul", "•", "Ro'yxat"], ["ol", "1.", "Raqamli ro'yxat"], ["todo", "☑", "Checklist"]];

export default function BlocksEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [blocks, setBlocks] = useState<Block[]>(() => parseBlocks(value));
  const [cur, setCur] = useState(0);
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

  const set = (i: number, p: Partial<Block>) => setBlocks((a) => a.map((b, k) => (k === i ? { ...b, ...p } : b)));
  const setType = (i: number, t: BType) => setBlocks((a) => a.map((b, k) => (k === i ? { ...b, t: b.t === t ? "p" : t, done: t === "todo" ? b.done ?? false : undefined } : b)));

  function onChange(i: number, v: string) {
    const b = blocks[i];
    let m: RegExpExecArray | null;
    if (b.t === "p" || b.t === "ul") {
      if (b.t === "p" && /^# /.test(v)) return setBlocks((a) => a.map((x, k) => (k === i ? { ...x, t: "h", text: v.slice(2) } : x)));
      if (b.t === "p" && /^[-*] /.test(v)) return setBlocks((a) => a.map((x, k) => (k === i ? { ...x, t: "ul", text: v.slice(2) } : x)));
      if (b.t === "p" && (m = /^\d+\. /.exec(v))) return setBlocks((a) => a.map((x, k) => (k === i ? { ...x, t: "ol", text: v.slice(m![0].length) } : x)));
      if ((m = /^\[([ xX]?)\] /.exec(v))) return setBlocks((a) => a.map((x, k) => (k === i ? { ...x, t: "todo", done: m![1].toLowerCase() === "x", text: v.slice(m![0].length) } : x)));
    }
    set(i, { text: v.replace(/\n/g, " ") });
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>, i: number) {
    const b = blocks[i];
    const el = e.currentTarget;
    const pos = el.selectionStart;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if ((b.t === "ul" || b.t === "ol" || b.t === "todo") && b.text === "") { setType(i, b.t); return; }
      const keep = b.text.slice(0, pos), rest = b.text.slice(el.selectionEnd);
      const nb: Block = { id: nid(), t: b.t === "h" || b.t === "p" ? "p" : b.t, text: rest, ...(b.t === "todo" ? { done: false } : {}) };
      setBlocks((a) => [...a.slice(0, i), { ...b, text: keep }, nb, ...a.slice(i + 1)]);
      want.current = { id: nb.id, at: 0 }; setCur(i + 1);
    } else if (e.key === "Backspace" && pos === 0 && el.selectionEnd === 0) {
      if (b.t !== "p") { e.preventDefault(); setType(i, b.t); }
      else if (i > 0) {
        e.preventDefault();
        const prev = blocks[i - 1];
        want.current = { id: prev.id, at: prev.text.length }; setCur(i - 1);
        setBlocks((a) => [...a.slice(0, i - 1), { ...prev, text: prev.text + b.text }, ...a.slice(i + 1)]);
      }
    } else if (e.key === "ArrowUp" && pos === 0 && i > 0) {
      e.preventDefault(); want.current = { id: blocks[i - 1].id, at: "end" }; setCur(i - 1); setBlocks((a) => [...a]);
    } else if (e.key === "ArrowDown" && pos === b.text.length && i < blocks.length - 1) {
      e.preventDefault(); want.current = { id: blocks[i + 1].id, at: 0 }; setCur(i + 1); setBlocks((a) => [...a]);
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>, i: number) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\n")) return;
    e.preventDefault();
    const add = parseBlocks(text.replace(/\r/g, ""));
    setBlocks((a) => (a[i].text === "" ? [...a.slice(0, i), ...add, ...a.slice(i + 1)] : [...a.slice(0, i + 1), ...add, ...a.slice(i + 1)]));
  }

  let n = 0;
  return (
    <div className="blocks" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) flush(); }}>
      {blocks.map((b, i) => {
        n = b.t === "ol" ? (blocks[i - 1]?.t === "ol" ? n + 1 : 1) : 0;
        return (
          <div key={b.id} className={"blk blk-" + b.t + (b.done ? " done" : "")}>
            {b.t === "ul" && <span className="bm">•</span>}
            {b.t === "ol" && <span className="bm">{n}.</span>}
            {b.t === "todo" && <button className={"sbox" + (b.done ? " on" : "")} aria-label={b.done ? "Qaytarish" : "Bajarildi"} onClick={() => set(i, { done: !b.done })}>{b.done ? "✓" : ""}</button>}
            <textarea ref={(el) => { refs.current[b.id] = el; }} rows={1} value={b.text} aria-label="Izoh" onFocus={() => setCur(i)}
              placeholder={blocks.length === 1 && !b.text ? "Izoh yozing. # sarlavha, - ro'yxat, 1. raqamli, [] checklist" : undefined}
              onChange={(e) => onChange(i, e.target.value)} onKeyDown={(e) => onKey(e, i)} onPaste={(e) => onPaste(e, i)} />
          </div>
        );
      })}
      <div className="blk-tools" role="toolbar" aria-label="Blok turi">
        {TOOLS.map(([t, label, title]) => (
          <button key={t} className={blocks[cur]?.t === t ? "on" : ""} title={title} aria-label={title}
            onMouseDown={(e) => e.preventDefault()} onClick={() => { if (t === "p") { if (blocks[cur]?.t !== "p") setType(cur, blocks[cur].t); } else setType(cur, t); }}>{label}</button>
        ))}
      </div>
    </div>
  );
}
