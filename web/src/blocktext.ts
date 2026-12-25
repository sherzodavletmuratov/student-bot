// Notion-style notes. Stored as plain text so search and the bot keep working:
//   # heading   - bullet   1. numbered   - [ ] / - [x] checklist   > toggle   anything else = paragraph
// A block nested under another is indented by two spaces per level.
export type BType = "p" | "h" | "ul" | "ol" | "todo" | "tg";
export type Block = { id: string; t: BType; text: string; done?: boolean; lvl: number };
export const MAX_LVL = 3;

let seq = 0;
const nid = () => `b${++seq}`;

export function parseBlocks(src: string): Block[] {
  return (src === "" ? [""] : src.split("\n")).map((raw) => {
    const sp = /^ */.exec(raw)![0].length;
    const lvl = Math.min(MAX_LVL, Math.floor(sp / 2));
    const line = raw.slice(sp);
    let m: RegExpExecArray | null;
    if ((m = /^- \[([ xX])\](?: (.*))?$/.exec(line))) return { id: nid(), lvl, t: "todo", text: m[2] ?? "", done: m[1] !== " " };
    if ((m = /^# (.*)$/.exec(line))) return { id: nid(), lvl, t: "h", text: m[1] };
    if ((m = /^> (.*)$/.exec(line))) return { id: nid(), lvl, t: "tg", text: m[1] };
    if ((m = /^[-*] (.*)$/.exec(line))) return { id: nid(), lvl, t: "ul", text: m[1] };
    if ((m = /^\d+\. (.*)$/.exec(line))) return { id: nid(), lvl, t: "ol", text: m[1] };
    return { id: nid(), lvl, t: "p", text: line };
  });
}

/** Number shown for the numbered item at index i (counts the unbroken run of numbered siblings above it). */
export function olNumber(bs: Block[], i: number): number {
  const L = bs[i].lvl;
  let n = 1;
  for (let j = i - 1; j >= 0; j--) {
    if (bs[j].lvl > L) continue;
    if (bs[j].lvl === L && bs[j].t === "ol") n++; else break;
  }
  return n;
}

export function serializeBlocks(bs: Block[]): string {
  if (bs.every((b) => b.t === "p" && !b.text.trim())) return "";
  return bs.map((b, i) => {
    const t = b.text.replace(/\n/g, " ");
    const body = b.t === "h" ? `# ${t}` : b.t === "tg" ? `> ${t}` : b.t === "ul" ? `- ${t}` : b.t === "ol" ? `${olNumber(bs, i)}. ${t}`
      : b.t === "todo" ? `- [${b.done ? "x" : " "}] ${t}` : t;
    return "  ".repeat(b.lvl) + body;
  }).join("\n");
}

export type Flat = { id: string; lvl: number; tg: boolean };

/**
 * Moves a block together with everything nested under it next to `overId`.
 * Dropping after an open toggle puts the block inside it; otherwise it takes the level of the row it lands beside.
 * Returns the new order and the levels that changed, or null when the move changes nothing.
 */
export function moveBlock(items: Flat[], id: string, overId: string, after: boolean, closed: Set<string>): { ids: string[]; lvls: Record<string, number> } | null {
  const from = items.findIndex((x) => x.id === id), to = items.findIndex((x) => x.id === overId);
  if (from < 0 || to < 0 || from === to) return null;
  let end = from + 1;
  while (end < items.length && items[end].lvl > items[from].lvl) end++;
  if (to > from && to < end) return null; // dropped onto its own children
  const group = items.slice(from, end);
  const rest = [...items.slice(0, from), ...items.slice(end)];
  const t = rest.findIndex((x) => x.id === overId), T = rest[t];
  let at = t, lvl = T.lvl;
  if (after) {
    at = t + 1;
    if (T.tg && !closed.has(T.id)) lvl = T.lvl + 1;
    else while (at < rest.length && rest[at].lvl > T.lvl) at++;
  }
  lvl = at === 0 ? 0 : Math.max(0, Math.min(MAX_LVL, lvl));
  const delta = lvl - group[0].lvl;
  const lvls: Record<string, number> = {};
  const moved = group.map((g) => { const l = Math.max(0, Math.min(MAX_LVL, g.lvl + delta)); if (l !== g.lvl) lvls[g.id] = l; return { ...g, lvl: l }; });
  const out = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
  if (out.every((x, i) => x.id === items[i].id) && Object.keys(lvls).length === 0) return null;
  return { ids: out.map((x) => x.id), lvls };
}
