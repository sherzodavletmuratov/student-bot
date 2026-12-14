import type { Deps, Keyboard, NewTask, Session, Store, Task, Telegram, Update } from "../supabase/functions/_shared/types.ts";

export const USER = 111;

export class MemoryStore implements Store {
  tasks: Task[] = [];
  sessions = new Map<number, Session>();
  planSentOn = new Map<number, string>();
  private seq = 0;

  async getSession(u: number) {
    return this.sessions.get(u) ?? null;
  }
  async setSession(s: Session) {
    this.sessions.set(s.userId, structuredClone(s));
  }
  async clearSession(u: number) {
    this.sessions.delete(u);
  }
  async listOpen(u: number) {
    return this.tasks
      .filter((t) => t.userId === u && !t.done)
      .sort((a, b) => a.quadrant - b.quadrant || a.rank - b.rank || a.createdAt.localeCompare(b.createdAt))
      .map((t) => ({ ...t }));
  }
  async getTask(u: number, id: string) {
    const t = this.tasks.find((x) => x.userId === u && x.id === id);
    return t ? { ...t } : null;
  }
  async createTask(n: NewTask) {
    this.seq += 1;
    const t: Task = {
      id: `id-${this.seq}`,
      userId: n.userId,
      title: n.title,
      kind: n.kind,
      quadrant: n.quadrant,
      rank: 1_000_000,
      deadline: n.deadline,
      firstStep: n.firstStep,
      firstStepAt: n.firstStepAt,
      firstStepSentAt: null,
      skippedOn: null,
      skips: 0,
      planOn: null,
      planPos: null,
      outcome: null,
      exploreAskedOn: null,
      done: false,
      doneAt: null,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, this.seq)).toISOString(),
    };
    this.tasks.push(t);
    return { ...t };
  }
  async setRanks(pairs: { id: string; rank: number }[]) {
    for (const p of pairs) {
      const t = this.tasks.find((x) => x.id === p.id);
      if (t) t.rank = p.rank;
    }
  }
  async markDone(_u: number, id: string, at: Date) {
    const t = this.tasks.find((x) => x.id === id)!;
    t.done = true;
    t.doneAt = at.toISOString();
  }
  async deleteTask(_u: number, id: string) {
    this.tasks = this.tasks.filter((x) => x.id !== id);
  }
  async skipTask(_u: number, id: string, localDate: string) {
    const t = this.tasks.find((x) => x.id === id)!;
    t.skippedOn = localDate;
    t.skips += 1;
    return t.skips;
  }
  async patchTask(_u: number, id: string, patch: Partial<Task>) {
    const t = this.tasks.find((x) => x.id === id);
    if (t) Object.assign(t, patch);
  }
  async dueExplorations(u: number, d: string) {
    return this.tasks
      .filter((t) => t.userId === u && !t.done && t.kind === "explore" && t.deadline !== null && t.deadline <= d && (t.exploreAskedOn === null || t.exploreAskedOn < d))
      .map((t) => ({ ...t }));
  }
  async setFirstStep(_u: number, id: string, text: string) {
    const t = this.tasks.find((x) => x.id === id);
    if (t) t.firstStep = text;
  }
  async dueFirstSteps(u: number, now: Date) {
    return this.tasks
      .filter((t) => t.userId === u && !t.done && t.firstStepSentAt === null && t.firstStepAt !== null && new Date(t.firstStepAt) <= now)
      .map((t) => ({ ...t }));
  }
  async markFirstStepSent(id: string, at: Date) {
    this.tasks.find((x) => x.id === id)!.firstStepSentAt = at.toISOString();
  }
  async getPlanSentOn(u: number) {
    return this.planSentOn.get(u) ?? null;
  }
  async setPlanSentOn(u: number, d: string) {
    this.planSentOn.set(u, d);
  }
  planMadeOn = new Map<number, string>();
  async listPlan(u: number, d: string) {
    return this.tasks
      .filter((t) => t.userId === u && t.planOn === d)
      .sort((a, b) => a.planPos! - b.planPos!)
      .map((t) => ({ ...t }));
  }
  async setPlan(u: number, d: string, ids: string[]) {
    for (const t of this.tasks) {
      if (t.userId === u && t.planOn === d && !ids.includes(t.id)) {
        t.planOn = null;
        t.planPos = null;
      }
    }
    ids.forEach((id, i) => {
      const t = this.tasks.find((x) => x.id === id)!;
      t.planOn = d;
      t.planPos = i + 1;
    });
  }
  async getPlanMadeOn(u: number) {
    return this.planMadeOn.get(u) ?? null;
  }
  async setPlanMadeOn(u: number, d: string) {
    this.planMadeOn.set(u, d);
  }
  async listDone(u: number, sinceIso: string) {
    return this.tasks
      .filter((t) => t.userId === u && t.done && t.doneAt! >= sinceIso)
      .sort((a, b) => a.doneAt!.localeCompare(b.doneAt!))
      .map((t) => ({ ...t }));
  }
}

export interface Sent {
  kind: "send" | "edit";
  text: string;
  kb?: Keyboard;
}

export class FakeTelegram implements Telegram {
  sent: Sent[] = [];
  answers: (string | undefined)[] = [];
  menus: { text: string; rows: string[][] }[] = [];
  async sendMenu(_c: number, text: string, rows: string[][]) {
    this.menus.push({ text, rows });
  }
  async send(_c: number, text: string, kb?: Keyboard) {
    this.sent.push({ kind: "send", text, kb });
  }
  async edit(_c: number, _m: number, text: string, kb?: Keyboard) {
    this.sent.push({ kind: "edit", text, kb });
  }
  async answer(_id: string, text?: string) {
    this.answers.push(text);
  }
  get last(): Sent {
    return this.sent[this.sent.length - 1];
  }
}

export function makeDeps(now: Date) {
  const store = new MemoryStore();
  const tg = new FakeTelegram();
  const clock = { now };
  const deps: Deps = { store, tg, now: () => clock.now, allowedUserId: USER };
  return { store, tg, deps, clock };
}

export const text = (t: string, from = USER): Update => ({
  message: { message_id: 1, text: t, from: { id: from }, chat: { id: from } },
});

export const press = (data: string, from = USER): Update => ({
  callback_query: { id: "cb", data, from: { id: from }, message: { message_id: 7, chat: { id: from } } },
});
