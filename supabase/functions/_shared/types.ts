export type Kind = "oneoff" | "goal" | "habit" | "learn" | "explore";
export type Quadrant = 1 | 2 | 3 | 4;

export interface Task {
  id: string;
  userId: number;
  title: string;
  kind: Kind;
  quadrant: Quadrant;
  rank: number;
  /** Local calendar date, YYYY-MM-DD */
  deadline: string | null;
  firstStep: string | null;
  /** UTC ISO timestamp of the "first 5 minutes" reminder */
  firstStepAt: string | null;
  firstStepSentAt: string | null;
  /** Local date (YYYY-MM-DD) the task was skipped from the daily plan */
  skippedOn: string | null;
  skips: number;
  /** Local date of the daily plan this task belongs to, and its position in it */
  planOn: string | null;
  planPos: number | null;
  /** "stopped" when an exploration was ended without continuing */
  outcome: string | null;
  /** Local date the verdict question was last sent (explorations only) */
  exploreAskedOn: string | null;
  done: boolean;
  doneAt: string | null;
  createdAt: string;
}

export interface NewTask {
  userId: number;
  title: string;
  kind: Kind;
  quadrant: Quadrant;
  deadline: string | null;
  firstStep: string | null;
  firstStepAt: string | null;
}

export interface Draft {
  title?: string;
  kind?: Kind;
  quadrant?: Quadrant;
  deadline?: string | null;
  firstStep?: string | null;
  firstStepAt?: string | null;
  /** Task being shrunk after repeated skips */
  taskId?: string;
}

export type Step =
  | "kind"
  | "quadrant"
  | "deadline"
  | "deadline_custom"
  | "start"
  | "start_custom"
  | "first_step"
  | "shrink"
  | "days";

export interface Session {
  userId: number;
  step: Step;
  draft: Draft;
}

export interface Store {
  getSession(userId: number): Promise<Session | null>;
  setSession(session: Session): Promise<void>;
  clearSession(userId: number): Promise<void>;
  /** Open tasks ordered by quadrant, then rank, then creation time. */
  listOpen(userId: number): Promise<Task[]>;
  getTask(userId: number, id: string): Promise<Task | null>;
  createTask(input: NewTask): Promise<Task>;
  setRanks(pairs: { id: string; rank: number }[]): Promise<void>;
  markDone(userId: number, id: string, at: Date): Promise<void>;
  deleteTask(userId: number, id: string): Promise<void>;
  /** Marks the task skipped for the day and returns how many times it was skipped in total. */
  skipTask(userId: number, id: string, localDate: string): Promise<number>;
  setFirstStep(userId: number, id: string, text: string): Promise<void>;
  patchTask(
    userId: number,
    id: string,
    patch: Partial<Pick<Task, "kind" | "deadline" | "outcome" | "exploreAskedOn" | "done" | "doneAt">>,
  ): Promise<void>;
  /** Open explorations whose deadline is today or earlier and that were not asked about today. */
  dueExplorations(userId: number, localDate: string): Promise<Task[]>;
  dueFirstSteps(userId: number, now: Date): Promise<Task[]>;
  markFirstStepSent(id: string, at: Date): Promise<void>;
  getPlanSentOn(userId: number): Promise<string | null>;
  setPlanSentOn(userId: number, localDate: string): Promise<void>;
  /** Plan of a local day: open AND done tasks, in plan order. */
  listPlan(userId: number, localDate: string): Promise<Task[]>;
  /** Makes `ids` (in this order) the plan of that day; other tasks leave it. */
  setPlan(userId: number, localDate: string, ids: string[]): Promise<void>;
  getPlanMadeOn(userId: number): Promise<string | null>;
  setPlanMadeOn(userId: number, localDate: string): Promise<void>;
  /** Tasks done at or after `sinceIso`, oldest first. */
  listDone(userId: number, sinceIso: string): Promise<Task[]>;
}

export type Keyboard = { text: string; callback_data: string }[][];

export interface Telegram {
  send(chatId: number, text: string, kb?: Keyboard): Promise<void>;
  edit(chatId: number, messageId: number, text: string, kb?: Keyboard): Promise<void>;
  answer(callbackId: string, text?: string): Promise<void>;
  /** Sends a message and installs the persistent bottom keyboard. */
  sendMenu(chatId: number, text: string, rows: string[][]): Promise<void>;
}

export interface Deps {
  store: Store;
  tg: Telegram;
  now: () => Date;
  allowedUserId: number;
}

// Minimal subset of the Telegram Update object that the bot reads.
export interface Update {
  message?: {
    message_id: number;
    text?: string;
    from?: { id: number };
    chat: { id: number };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number };
    message?: { message_id: number; chat: { id: number } };
  };
}
