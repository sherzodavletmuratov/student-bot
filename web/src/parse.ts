// Natural-language date/time recognition for quick add. Plain rules, no AI.
export type Parsed = { title: string; dueOn: string | null; dueTime: string | null; tags: string[] };

export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const WEEKDAYS: Record<string, number> = {
  yakshanba: 0, dushanba: 1, seshanba: 2, chorshanba: 3, payshanba: 4, juma: 5, shanba: 6,
  воскресенье: 0, понедельник: 1, вторник: 2, среда: 3, четверг: 4, пятница: 5, суббота: 6,
};

export function parseQuick(input: string, now: Date = new Date()): Parsed {
  let s = " " + input.trim() + " ";
  let dueOn: string | null = null;
  let dueTime: string | null = null;
  const cut = (re: RegExp) => { s = s.replace(re, " "); };

  // #tags
  const tags: string[] = [];
  s = s.replace(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu, (_m, t: string) => { tags.push(t.toLowerCase()); return " "; });

  // time: 18:00, 18.30, "soat 18", "в 18:00"
  let m = s.match(/(?:^|\s)(?:soat|в)?\s*([01]?\d|2[0-3])[:.]([0-5]\d)(?=\s|$)/i);
  if (m) { dueTime = `${pad(+m[1])}:${m[2]}`; cut(m[0].trim() ? new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : /x^/); }
  else {
    m = s.match(/(?:^|\s)(?:soat|в)\s+([01]?\d|2[0-3])(?=\s|$)/i);
    if (m) { dueTime = `${pad(+m[1])}:00`; cut(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))); }
  }

  const lower = () => s.toLowerCase();
  const take = (word: string) => {
    const i = lower().search(new RegExp(`(?:^|\\s)${word}(?=\\s|$)`));
    if (i < 0) return false;
    s = s.slice(0, i) + " " + s.slice(i + word.length + (s[i] === " " ? 1 : 0));
    return true;
  };

  if (take("bugun") || take("сегодня")) dueOn = ymd(now);
  else if (take("indinga") || take("послезавтра")) dueOn = ymd(addDays(now, 2));
  else if (take("ertaga") || take("завтра")) dueOn = ymd(addDays(now, 1));
  else {
    const k = s.match(/(?:^|\s)(\d{1,3})\s*kundan\s+keyin(?=\s|$)/i) || s.match(/(?:^|\s)через\s+(\d{1,3})\s+д(?:ень|ня|ней)(?=\s|$)/i);
    if (k) { dueOn = ymd(addDays(now, +k[1])); s = s.replace(k[0], " "); }
    else {
      for (const [name, idx] of Object.entries(WEEKDAYS)) {
        const re = new RegExp(`(?:^|\\s)${name}(?:\\s+kuni)?(?=\\s|$)`, "i");
        const w = s.match(re);
        if (w) {
          let diff = (idx - now.getDay() + 7) % 7;
          if (diff === 0) diff = 7;
          dueOn = ymd(addDays(now, diff));
          s = s.replace(w[0], " ");
          break;
        }
      }
    }
  }
  if (dueTime && !dueOn) dueOn = ymd(now);

  let title = s.replace(/\s+/g, " ").trim();
  if (title) title = title[0].toUpperCase() + title.slice(1);
  return { title, dueOn, dueTime, tags };
}

export function niceDate(dueOn: string | null, dueTime: string | null, now: Date = new Date()): string {
  if (!dueOn) return "";
  const t = ymd(now);
  const tm = ymd(addDays(now, 1));
  const y = ymd(addDays(now, -1));
  const day = dueOn === t ? "Bugun" : dueOn === tm ? "Ertaga" : dueOn === y ? "Kecha" : dueOn.split("-").reverse().slice(0, 2).join(".");
  return dueTime ? `${day}, ${dueTime.slice(0, 5)}` : day;
}

const SHORT_M = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const SHORT_WD = ["Yak", "Du", "Se", "Ch", "Pa", "Ju", "Sh"];
/** Compact label for list rows: Bugun, Ertaga, Kecha, Du (within a week), 20 dek. Time is appended when set. */
export function shortDate(dueOn: string | null, dueTime: string | null, now: Date = new Date()): string {
  if (!dueOn) return "";
  const [y, m, d] = dueOn.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((day.getTime() - base.getTime()) / 86400000);
  const label = diff === 0 ? "Bugun" : diff === 1 ? "Ertaga" : diff === -1 ? "Kecha"
    : diff > 1 && diff < 7 ? SHORT_WD[day.getDay()] : `${d} ${SHORT_M[m - 1]}`;
  return dueTime ? `${label} ${dueTime.slice(0, 5)}` : label;
}
