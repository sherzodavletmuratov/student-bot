import type { Deps } from "./types.ts";
import { ensurePlan } from "./plan.ts";
import {
  esc,
  formatPlan,
  localDate,
  localMinutes,
  PLAN_HOUR_LOCAL,
  planKb,
  reminderKb,
  verdictKb,
} from "./logic.ts";

export interface TickResult {
  planSent: boolean;
  remindersSent: number;
  explorationsAsked: number;
}

/**
 * Runs every minute (pg_cron). Idempotent:
 *  - the morning plan goes out once per local day, at 06:00 or later
 *    (so a missed tick is caught up, not lost);
 *  - each "first 5 minutes" reminder is sent once.
 */
export async function runTick(deps: Deps): Promise<TickResult> {
  const { store, tg, now, allowedUserId: userId } = deps;
  const moment = now();
  const today = localDate(moment);
  const result: TickResult = { planSent: false, remindersSent: 0, explorationsAsked: 0 };

  if (localMinutes(moment) >= PLAN_HOUR_LOCAL * 60 && (await store.getPlanSentOn(userId)) !== today) {
    const plan = await ensurePlan(deps, userId);
    await tg.send(userId, formatPlan(plan), planKb(plan));
    await store.setPlanSentOn(userId, today);
    result.planSent = true;
  }

  // Explorations whose time is up: ask for a verdict, once per day until answered (from 06:00).
  if (localMinutes(moment) >= PLAN_HOUR_LOCAL * 60) {
    for (const task of await store.dueExplorations(userId, today)) {
      await tg.send(
        userId,
        `🔬 <b>Muddat tugadi:</b> ${esc(task.title)}\n\nXulosa qanday?`,
        verdictKb(task.id),
      );
      await store.patchTask(userId, task.id, { exploreAskedOn: today });
      result.explorationsAsked += 1;
    }
  }

  for (const task of await store.dueFirstSteps(userId, moment)) {
    const step = task.firstStep ? `\n👣 ${esc(task.firstStep)}` : "";
    await tg.send(userId, `⏰ <b>${esc(task.title)}</b>${step}\n\nHozir faqat 5 daqiqa boshlang.`, reminderKb(task.id));
    await store.markFirstStepSent(task.id, moment);
    result.remindersSent += 1;
  }
  return result;
}
