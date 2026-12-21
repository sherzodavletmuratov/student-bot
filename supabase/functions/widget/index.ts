// Read-only endpoint for the home-screen widget: only TODAY's open tasks.
// Auth: secret `x-widget-key` header or `?k=` (WIDGET_KEY). Never returns anything but titles/times/quadrants.
import { createClient } from "@supabase/supabase-js";
import { safeEqual } from "../_shared/util.ts";

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
};

const widgetKey = need("WIDGET_KEY");
const ownerId = Number(need("ALLOWED_USER_ID"));
const db = createClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const TZ = "Asia/Tashkent"; // UTC+5, no daylight saving, same as Samarkand

const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); // YYYY-MM-DD

type Item = { t: string; tm: string | null; q: number; s: boolean };

Deno.serve(async (req) => {
  // Key in the header (Scriptable, native app) or as ?k= (Kustom/KWGT cannot set headers).
  const given = req.headers.get("x-widget-key") ?? new URL(req.url).searchParams.get("k") ?? "";
  if (req.method !== "GET" || !safeEqual(given, widgetKey)) return new Response("forbidden", { status: 403 });
  try {
    const today = dayOf(new Date());
    const [tasks, subs, doneToday, late] = await Promise.all([
      db.from("tasks").select("title,due_time,quadrant").eq("user_id", ownerId).eq("done", false).eq("due_on", today),
      db.from("subtasks").select("title,due_time,task_id").eq("user_id", ownerId).eq("done", false).eq("due_on", today),
      db.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", ownerId).eq("done", true).gte("done_at", `${today}T00:00:00+05:00`),
      db.from("tasks").select("id", { count: "exact", head: true }).eq("user_id", ownerId).eq("done", false).lt("due_on", today),
    ]);
    if (tasks.error || subs.error) throw tasks.error ?? subs.error;

    const items: Item[] = (tasks.data ?? []).map((r) => ({ t: r.title, tm: r.due_time ? String(r.due_time).slice(0, 5) : null, q: r.quadrant, s: false }));
    const ids = [...new Set((subs.data ?? []).map((x) => x.task_id))];
    if (ids.length > 0) {
      const parents = await db.from("tasks").select("id,quadrant").eq("done", false).in("id", ids);
      const q = new Map((parents.data ?? []).map((p) => [p.id, p.quadrant as number]));
      for (const x of subs.data ?? []) {
        if (q.has(x.task_id)) items.push({ t: x.title, tm: x.due_time ? String(x.due_time).slice(0, 5) : null, q: q.get(x.task_id)!, s: true });
      }
    }
    items.sort((a, b) => (a.tm ?? "99").localeCompare(b.tm ?? "99"));
    return Response.json({ date: today, open: items, done: doneToday.count ?? 0, late: late.count ?? 0 }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error("widget failed:", err);
    return new Response("error", { status: 500 });
  }
});
