// Vazifam — "Bugun" vidjeti (Scriptable). Faqat bugungi vazifalar.
// Birinchi marta: skriptni Scriptable ilovasida ▶ bilan ishga tushiring va kalitni kiriting.

const FN_URL = "https://ngcvqwtvztcvebgnacpl.supabase.co/functions/v1/widget";
const SITE = "https://student-bot-kappa.vercel.app";
const KEY_NAME = "vazifam.widget.key";
const QC = { 1: "#D64545", 3: "#E5A12B", 2: "#4C6EF5", 4: "#8A93A0" }; // bazadagi kvadrant -> rang
const MON = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const WD = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];

const dark = Device.isUsingDarkAppearance();
const C = dark
  ? { bg1: "#1B1C1F", bg2: "#121314", ink: "#F3F4F6", mute: "#9AA0A8", track: "#2D2F34", acc: "#2DD4BF", chip: "#26282C" }
  : { bg1: "#FFFFFF", bg2: "#F1F4F6", ink: "#14171A", mute: "#6B7280", track: "#E3E7EB", acc: "#0F766E", chip: "#EEF1F4" };
const col = (h) => new Color(h);

async function getKey() {
  if (Keychain.contains(KEY_NAME)) return Keychain.get(KEY_NAME);
  if (config.runsInWidget) return null;
  const a = new Alert();
  a.title = "Vidjet kaliti";
  a.message = "Supabase'ga qo'ygan WIDGET_KEY qiymatini kiriting";
  a.addSecureTextField("kalit");
  a.addAction("Saqlash");
  a.addCancelAction("Bekor");
  if ((await a.present()) < 0) return null;
  const v = a.textFieldValue(0).trim();
  if (!v) return null;
  Keychain.set(KEY_NAME, v);
  return v;
}

async function load(key) {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.cacheDirectory(), "vazifam-widget.json");
  try {
    const r = new Request(FN_URL);
    r.headers = { "x-widget-key": key };
    r.timeoutInterval = 15;
    const txt = await r.loadString();
    if (r.response.statusCode === 403) return { bad: true };
    if (r.response.statusCode !== 200) throw new Error("status");
    const j = JSON.parse(txt);
    fm.writeString(cache, txt);
    return j;
  } catch (e) {
    if (fm.fileExists(cache)) return Object.assign(JSON.parse(fm.readString(cache)), { stale: true });
    return null;
  }
}

function ringImage(done, total, size, label, w) {
  const dc = new DrawContext();
  dc.size = new Size(size, size);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const c = size / 2, rad = size / 2 - w / 2 - 1;
  const arc = (frac, hex) => {
    const n = Math.max(2, Math.round(140 * frac));
    const p = new Path();
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + 2 * Math.PI * frac * (i / n);
      const pt = new Point(c + rad * Math.cos(a), c + rad * Math.sin(a));
      if (i === 0) p.move(pt); else p.addLine(pt);
    }
    dc.addPath(p); dc.setStrokeColor(col(hex)); dc.setLineWidth(w); dc.strokePath();
  };
  arc(1, C.track);
  if (total > 0 && done > 0) arc(Math.min(1, done / total), C.acc);
  dc.setFont(Font.boldRoundedSystemFont(size * 0.34));
  dc.setTextColor(col(C.ink));
  dc.setTextAlignedCenter();
  dc.drawTextInRect(String(label), new Rect(0, c - size * 0.22, size, size * 0.46));
  return dc.getImage();
}

function dateLine() {
  const d = new Date();
  return `${WD[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`;
}

function taskRow(parent, it, fs, gap) {
  const r = parent.addStack();
  r.centerAlignContent();
  r.spacing = 8;
  const dot = r.addStack();
  dot.size = new Size(7, 7);
  dot.cornerRadius = 3.5;
  dot.backgroundColor = col(QC[it.q] || QC[4]);
  const t = r.addText((it.s ? "↳ " : "") + it.t);
  t.font = Font.mediumSystemFont(fs);
  t.textColor = col(C.ink);
  t.lineLimit = 1;
  r.addSpacer();
  if (it.tm) {
    const tm = r.addText(it.tm);
    tm.font = Font.mediumRoundedSystemFont(fs - 2);
    tm.textColor = col(C.mute);
  }
  if (gap) parent.addSpacer(gap);
}

function base() {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [col(C.bg1), col(C.bg2)];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.url = SITE;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  return w;
}

function note(w, text) {
  w.addSpacer();
  const t = w.addText(text);
  t.font = Font.mediumSystemFont(12);
  t.textColor = col(C.mute);
  t.centerAlignText();
  w.addSpacer();
  return w;
}

function emptyText(d) {
  return d.done > 0 ? "Hammasi bajarildi ✓" : "Bugunga vazifa yo'q";
}

function small(d) {
  const w = base();
  w.setPadding(14, 14, 12, 14);
  const h = w.addText("BUGUN");
  h.font = Font.boldSystemFont(11); h.textColor = col(C.acc);
  const n = w.addText(String(d.open.length));
  n.font = Font.boldRoundedSystemFont(40); n.textColor = col(C.ink);
  const sub = w.addText(d.open.length ? "ta vazifa qoldi" : emptyText(d));
  sub.font = Font.mediumSystemFont(11); sub.textColor = col(C.mute);
  w.addSpacer(8);
  d.open.slice(0, 2).forEach((it) => taskRow(w, it, 12, 5));
  w.addSpacer();
  return w;
}

function medium(d) {
  const w = base();
  w.setPadding(14, 16, 14, 16);
  const row = w.addStack();
  row.spacing = 16;
  const left = row.addStack();
  left.layoutVertically();
  left.size = new Size(84, 0);
  const total = d.open.length + d.done;
  left.addImage(ringImage(d.done, total, 76, d.open.length, 8)).imageSize = new Size(76, 76);
  left.addSpacer(8);
  const l1 = left.addText("Bugun"); l1.font = Font.boldSystemFont(14); l1.textColor = col(C.ink);
  const l2 = left.addText(dateLine()); l2.font = Font.mediumSystemFont(10); l2.textColor = col(C.mute); l2.lineLimit = 1; l2.minimumScaleFactor = 0.8;
  const right = row.addStack();
  right.layoutVertically();
  if (!d.open.length) {
    right.addSpacer();
    const t = right.addText(emptyText(d)); t.font = Font.semiboldSystemFont(14); t.textColor = col(C.ink);
    right.addSpacer();
  } else {
    const max = 4;
    d.open.slice(0, max).forEach((it) => taskRow(right, it, 13, 9));
    if (d.open.length > max) {
      const m = right.addText(`+${d.open.length - max} yana`); m.font = Font.mediumSystemFont(11); m.textColor = col(C.mute);
    }
    right.addSpacer();
  }
  return w;
}

function large(d) {
  const w = base();
  w.setPadding(16, 18, 14, 18);
  const head = w.addStack();
  head.centerAlignContent();
  const hl = head.addStack();
  hl.layoutVertically();
  const t1 = hl.addText("Bugun"); t1.font = Font.boldSystemFont(22); t1.textColor = col(C.ink);
  const t2 = hl.addText(dateLine() + (d.open.length ? ` · ${d.open.length} ta qoldi` : "")); t2.font = Font.mediumSystemFont(12); t2.textColor = col(C.mute);
  head.addSpacer();
  head.addImage(ringImage(d.done, d.open.length + d.done, 52, d.open.length, 6)).imageSize = new Size(52, 52);
  w.addSpacer(12);
  if (!d.open.length) return note(w, emptyText(d));
  const max = 9;
  d.open.slice(0, max).forEach((it) => taskRow(w, it, 14, 10));
  w.addSpacer();
  const foot = w.addStack();
  if (d.open.length > max) { const m = foot.addText(`+${d.open.length - max} yana`); m.font = Font.mediumSystemFont(11); m.textColor = col(C.mute); }
  foot.addSpacer();
  if (d.late > 0) { const l = foot.addText(`⚠ ${d.late} ta kechikkan`); l.font = Font.semiboldSystemFont(11); l.textColor = col("#D64545"); }
  return w;
}

function lock(d, fam) {
  const w = new ListWidget();
  w.url = SITE;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (fam === "accessoryInline") { w.addText(`Bugun: ${d.open.length} ta vazifa`); return w; }
  if (fam === "accessoryCircular") {
    const a = w.addText(String(d.open.length)); a.font = Font.boldRoundedSystemFont(22); a.centerAlignText();
    const b = w.addText("bugun"); b.font = Font.systemFont(9); b.centerAlignText();
    return w;
  }
  const h = w.addText(`Bugun · ${d.open.length} ta`); h.font = Font.boldSystemFont(13);
  d.open.slice(0, 2).forEach((it) => { const t = w.addText((it.tm ? it.tm + " " : "") + it.t); t.font = Font.systemFont(12); t.lineLimit = 1; });
  if (!d.open.length) w.addText(emptyText(d)).font = Font.systemFont(12);
  return w;
}

async function main() {
  const fam = config.widgetFamily || "medium";
  const key = await getKey();
  let w;
  if (!key) {
    w = note(base(), "Skriptni Scriptable ilovasida bir marta ishga tushiring (▶)");
  } else {
    const d = await load(key);
    if (!d) w = note(base(), "Ma'lumot olinmadi. Internetni tekshiring.");
    else if (d.bad) { w = note(base(), "Kalit noto'g'ri. Skriptni ▶ bilan qayta ishga tushiring."); if (!config.runsInWidget) Keychain.remove(KEY_NAME); }
    else if (fam.startsWith("accessory")) w = lock(d, fam);
    else if (fam === "small") w = small(d);
    else if (fam === "large") w = large(d);
    else w = medium(d);
  }
  if (config.runsInWidget) Script.setWidget(w);
  else { await w.presentMedium(); }
  Script.complete();
}
await main();
