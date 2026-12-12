import type { Deps, Task } from "./types.ts";
import { buildPlan, localDate } from "./logic.ts";

/**
 * Today's plan. Built once per local day from the open tasks (max 3),
 * then stored: it stays fixed, done tasks stay in it, and the user may
 * reorder it or add tasks by hand.
 */
export async function ensurePlan(deps: Deps, userId: number): Promise<Task[]> {
  const { store, now } = deps;
  const today = localDate(now());
  // Usual case (plan already made today): both reads go out together, one round trip.
  const [madeOn, existing] = await Promise.all([store.getPlanMadeOn(userId), store.listPlan(userId, today)]);
  if (madeOn === today) return existing;
  const plan = buildPlan(await store.listOpen(userId), today);
  await store.setPlan(userId, today, plan.map((t) => t.id));
  await store.setPlanMadeOn(userId, today);
  return store.listPlan(userId, today);
}
