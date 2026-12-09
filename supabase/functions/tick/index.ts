import { runTick } from "../_shared/tick.ts";
import { createStore } from "../_shared/store.ts";
import { createTelegram } from "../_shared/telegram.ts";
import { safeEqual } from "../_shared/util.ts";

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
};

const cronSecret = need("CRON_SECRET");
const deps = {
  store: createStore(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY")),
  tg: createTelegram(need("BOT_TOKEN")),
  now: () => new Date(),
  allowedUserId: Number(need("ALLOWED_USER_ID")),
};

Deno.serve(async (req) => {
  const header = req.headers.get("x-cron-secret") ?? "";
  if (!safeEqual(header, cronSecret)) return new Response("forbidden", { status: 403 });
  try {
    const result = await runTick(deps);
    return Response.json(result);
  } catch (err) {
    console.error("tick failed:", err);
    return new Response("error", { status: 500 });
  }
});
