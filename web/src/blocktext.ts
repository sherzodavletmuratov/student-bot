// Notion-style notes. Stored as plain text so search and the bot keep working:
//   # heading   - bullet   1. numbered   - [ ] / - [x] checklist   anything else = paragraph
export type BType = "p" | "h" | "ul" | "ol" | "todo";
export type Block = { id: string; t: BType; text: string; done?: boolean };

let seq = 0;
const nid = () => `b${++seq}`;

export function parseBlocks(src: string): Block[] {
  const out: Block[] = (src === "" ? [""] : src.split("\n")).map((line) => {
    let m: RegExpExecArray | null;
    if ((m = /^- \[([ xX])\](?: (.*))?$/.exec(line))) return { id: nid(), t: "todo", text: m[2] ?? "", done: m[1] !== " " };
    if ((m = /^# (.*)$/.exec(line))) return { id: nid(), t: "h", text: m[1] };
    if ((m = /^[-*] (.*)$/.exec(line))) return { id: nid(), t: "ul", text: m[1] };
    if ((m = /^\d+\. (.*)$/.exec(line))) return { id: nid(), t: "ol", text: m[1] };
    return { id: nid(), t: "p", text: line };
  });
  return out;
}

export function serializeBlocks(bs: Block[]): string {
  if (bs.every((b) => b.t === "p" && !b.text.trim())) return "";
  let n = 0;
  return bs.map((b, i) => {
    n = b.t === "ol" ? (bs[i - 1]?.t === "ol" ? n + 1 : 1) : 0;
    const t = b.text.replace(/\n/g, " ");
    return b.t === "h" ? `# ${t}` : b.t === "ul" ? `- ${t}` : b.t === "ol" ? `${n}. ${t}` : b.t === "todo" ? `- [${b.done ? "x" : " "}] ${t}` : t;
  }).join("\n");
}

