import { handleUpdate } from "../_shared/handler.ts";
import { createStore } from "../_shared/store.ts";
import { createTelegram } from "../_shared/telegram.ts";
import { safeEqual } from "../_shared/util.ts";
import type { Update } from "../_shared/types.ts";

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
};

const webhookSecret = need("WEBHOOK_SECRET");
const deps = {
  store: createStore(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY")),
  tg: createTelegram(need("BOT_TOKEN")),
  now: () => new Date(),
  allowedUserId: Number(need("ALLOWED_USER_ID")),
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  const header = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!safeEqual(header, webhookSecret)) return new Response("forbidden", { status: 403 });

  let update: Update;
  try {
    update = await req.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }
  try {
    await handleUpdate(update, deps);
  } catch (err) {
    // Always answer 200: otherwise Telegram keeps retrying the same update.
    console.error("handleUpdate failed:", err);
  }
  return new Response("ok");
});
