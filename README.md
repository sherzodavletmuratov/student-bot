# Vazifa Bot

A personal Telegram task manager built around the Eisenhower matrix and a daily plan. It runs entirely in the cloud (Supabase), so it keeps working when my laptop is off, and every device that opens the same Telegram chat sees the same tasks.

> Personal project, built for my own daily use. Not a commercial product.

## The idea

Capture a task in seconds, then trust the bot to bring it back at the right time. Adding a task is two taps:

1. **Type**: one-off / goal / habit / learning
2. **Priority**: important + urgent, not important + urgent, important + not urgent, neither

Then a short, type-specific step makes it easy to actually start:

| Type | The bot asks | Then |
|---|---|---|
| One-off (e.g. homework) | deadline, and *when to do the first 5 minutes* | sends a reminder at that time |
| Goal | the first small step | shows it in the daily plan |
| Habit / learning | nothing yet | stored; daily check-ins are planned |

Every morning at 06:00 (Tashkent time) the bot sends a plan of up to three items with ✅ / ⏭ buttons. Inside each quadrant the most important task is on top (new tasks are placed by deadline; ⬆️ ⬇️ reorder manually).

## Architecture

```
Telegram ──webhook──▶ Supabase Edge Function `telegram-bot` ──▶ Postgres
                                                                   ▲
pg_cron (every minute) ──▶ Edge Function `tick` ───────────────────┘
                              └─ morning plan, first-step reminders
```

- **No server to keep alive.** Telegram pushes updates to an Edge Function; there is no polling process and no sleeping free-tier web service.
- **Stateless webhook.** The in-progress "add task" conversation is stored in a `sessions` table.
- **Idempotent scheduler.** `tick` sends the daily plan once per local day (and catches up if a minute was missed) and each reminder exactly once.
- **Pure core, thin shell.** All behaviour lives in `supabase/functions/_shared` behind `Store` and `Telegram` interfaces. Tests run the real handler against an in-memory store, with no network.

## Security

- Telegram requests are accepted only with the secret header set via `setWebhook` (constant-time compare); the cron endpoint uses its own secret.
- The bot answers a single Telegram user id and ignores everyone else.
- Row Level Security is enabled on every table with **no policies**, so the public API can read nothing; only the Edge Functions (service role) can.
- No secrets in the repository: see `.env.example`.

## Free-tier limits (checked against the official docs, Dec 2026)

- Supabase Free pauses a project after one week of low activity and has no automatic backups. This repo includes a daily keep-alive request (`.github/workflows/keepalive.yml`) and a local backup script (`scripts/backup.sh`).
- Edge Functions on Free: 500,000 invocations per month. The every-minute `tick` uses about 43,000.
- There is no uptime guarantee on the free plan.

## Setup

1. Create a Supabase project and a bot with @BotFather.
2. `cp .env.example .env`, fill it in, then:
   ```bash
   supabase link --project-ref <ref>
   supabase db push
   supabase secrets set --env-file .env
   supabase functions deploy telegram-bot tick
   ```
3. Enable `pg_cron` and `pg_net`, then run `supabase/setup_cron.sql` in the SQL editor (fill in the placeholders).
4. `BOT_TOKEN=... WEBHOOK_SECRET=... PROJECT_REF=... ./scripts/set-webhook.sh`
5. Optional: add `SUPABASE_URL` and `SUPABASE_ANON_KEY` as repository secrets for the keep-alive workflow.

## Development

```bash
npm install
npm test           # 22 tests, Node 22+
npm run typecheck
```

## Status

Built: matrix capture flow, list/card/done/delete/reorder, daily plan, first-step reminders.
Not built yet: habit check-ins and streaks, learning sessions, shrinking skipped steps, evening report, weekly stats, recurring tasks.

Honest note: the logic is covered by tests, but the first deploy against a live Supabase project and Telegram is the real end-to-end check.

## History

The first version (Python, polling, SQLite, built for student assignments) is kept under the git tag `v1-python-polling`. AI tools were used as a coding assistant.
