import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NewTask, Session, Store, Task } from "./types.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

function toTask(r: Row): Task {
  return {
    id: r.id,
    userId: Number(r.user_id),
    title: r.title,
    kind: r.kind,
    quadrant: r.quadrant,
    rank: r.rank,
    deadline: r.deadline,
    firstStep: r.first_step,
    firstStepAt: r.first_step_at,
    firstStepSentAt: r.first_step_sent_at,
    skippedOn: r.skipped_on,
    skips: r.skips,
    planOn: r.plan_on ?? null,
    planPos: r.plan_pos ?? null,
    outcome: r.outcome ?? null,
    exploreAskedOn: r.explore_asked_on ?? null,
    done: r.done,
    doneAt: r.done_at,
    createdAt: r.created_at,
  };
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export function createStore(url: string, serviceKey: string): Store {
  const db: SupabaseClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async getSession(userId) {
      const data = check(await db.from("sessions").select("*").eq("user_id", userId).maybeSingle());
      return data ? { userId, step: data.step, draft: data.draft } : null;
    },
    async setSession(s: Session) {
      check(
        await db.from("sessions").upsert({
          user_id: s.userId,
          step: s.step,
          draft: s.draft,
          updated_at: new Date().toISOString(),
        }),
      );
    },
    async clearSession(userId) {
      check(await db.from("sessions").delete().eq("user_id", userId));
    },
    async listOpen(userId) {
      const rows = check(
        await db
          .from("tasks")
          .select("*")
          .eq("user_id", userId)
          .eq("done", false)
          .order("quadrant")
          .order("rank")
          .order("created_at"),
      );
      return (rows ?? []).map(toTask);
    },
    async getTask(userId, id) {
      const row = check(await db.from("tasks").select("*").eq("user_id", userId).eq("id", id).maybeSingle());
      return row ? toTask(row) : null;
    },
    async createTask(t: NewTask) {
      const row = check(
        await db
          .from("tasks")
          .insert({
            user_id: t.userId,
            title: t.title,
            kind: t.kind,
            quadrant: t.quadrant,
            rank: 1_000_000, // temporary: handler re-ranks the whole quadrant right after
            deadline: t.deadline,
            first_step: t.firstStep,
            first_step_at: t.firstStepAt,
          })
          .select()
          .single(),
      );
      return toTask(row);
    },
    async setRanks(pairs) {
      // independent rows: run the updates in parallel (one network round trip, not N)
      const results = await Promise.all(pairs.map((p) => db.from("tasks").update({ rank: p.rank }).eq("id", p.id)));
      results.forEach(check);
    },
    async markDone(userId, id, at) {
      check(await db.from("tasks").update({ done: true, done_at: at.toISOString() }).eq("user_id", userId).eq("id", id));
    },
    async deleteTask(userId, id) {
      check(await db.from("tasks").delete().eq("user_id", userId).eq("id", id));
    },
    async skipTask(userId, id, localDate) {
      const row = check(await db.from("tasks").select("skips").eq("user_id", userId).eq("id", id).maybeSingle());
      if (!row) return 0;
      check(
        await db.from("tasks").update({ skipped_on: localDate, skips: row.skips + 1 }).eq("user_id", userId).eq("id", id),
      );
      return row.skips + 1;
    },
    async patchTask(userId, id, patch) {
      const row: Row = {};
      if ("kind" in patch) row.kind = patch.kind;
      if ("deadline" in patch) row.deadline = patch.deadline;
      if ("outcome" in patch) row.outcome = patch.outcome;
      if ("exploreAskedOn" in patch) row.explore_asked_on = patch.exploreAskedOn;
      if ("done" in patch) row.done = patch.done;
      if ("doneAt" in patch) row.done_at = patch.doneAt;
      check(await db.from("tasks").update(row).eq("user_id", userId).eq("id", id));
    },
    async dueExplorations(userId, localDate) {
      const rows = check(
        await db
          .from("tasks")
          .select("*")
          .eq("user_id", userId)
          .eq("done", false)
          .eq("kind", "explore")
          .not("deadline", "is", null)
          .lte("deadline", localDate)
          .or(`explore_asked_on.is.null,explore_asked_on.lt.${localDate}`),
      );
      return (rows ?? []).map(toTask);
    },
    async setFirstStep(userId, id, text) {
      check(await db.from("tasks").update({ first_step: text }).eq("user_id", userId).eq("id", id));
    },
    async dueFirstSteps(userId, now) {
      const rows = check(
        await db
          .from("tasks")
          .select("*")
          .eq("user_id", userId)
          .eq("done", false)
          .is("first_step_sent_at", null)
          .not("first_step_at", "is", null)
          .lte("first_step_at", now.toISOString()),
      );
      return (rows ?? []).map(toTask);
    },
    async markFirstStepSent(id, at) {
      check(await db.from("tasks").update({ first_step_sent_at: at.toISOString() }).eq("id", id));
    },
    async getPlanSentOn(userId) {
      const row = check(await db.from("bot_users").select("plan_sent_on").eq("user_id", userId).maybeSingle());
      return row?.plan_sent_on ?? null;
    },
    async setPlanSentOn(userId, localDate) {
      check(await db.from("bot_users").upsert({ user_id: userId, plan_sent_on: localDate }));
    },
    async listPlan(userId, localDate) {
      const rows = check(
        await db.from("tasks").select("*").eq("user_id", userId).eq("plan_on", localDate).order("plan_pos"),
      );
      return (rows ?? []).map(toTask);
    },
    async setPlan(userId, localDate, ids) {
      let clear = db.from("tasks").update({ plan_on: null, plan_pos: null }).eq("user_id", userId).eq("plan_on", localDate);
      if (ids.length > 0) clear = clear.not("id", "in", `(${ids.join(",")})`);
      const results = await Promise.all([
        clear,
        ...ids.map((id, i) =>
          db.from("tasks").update({ plan_on: localDate, plan_pos: i + 1 }).eq("user_id", userId).eq("id", id)
        ),
      ]);
      results.forEach(check);
    },
    async getPlanMadeOn(userId) {
      const row = check(await db.from("bot_users").select("plan_made_on").eq("user_id", userId).maybeSingle());
      return row?.plan_made_on ?? null;
    },
    async setPlanMadeOn(userId, localDate) {
      check(await db.from("bot_users").upsert({ user_id: userId, plan_made_on: localDate }));
    },
    async listDone(userId, sinceIso) {
      const rows = check(
        await db.from("tasks").select("*").eq("user_id", userId).eq("done", true).gte("done_at", sinceIso).order("done_at"),
      );
      return (rows ?? []).map(toTask);
    },
  };
}
