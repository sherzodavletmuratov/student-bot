-- Vazifam: Inbox as a "draft" box (tasks not yet sorted) and deadlines for subtasks (goal steps).
alter table public.tasks    add column if not exists inbox    boolean not null default false;
alter table public.subtasks add column if not exists due_on   date;
alter table public.subtasks add column if not exists due_time time;
create index if not exists subtasks_due_idx on public.subtasks (user_id, due_on) where not done and due_on is not null;
