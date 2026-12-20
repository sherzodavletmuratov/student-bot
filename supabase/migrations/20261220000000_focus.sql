-- Vazifam: Pomodoro / stopwatch focus records. Only the owner login can read/write.
create table public.focus_records (
  id          uuid primary key default gen_random_uuid(),
  user_id     bigint      not null,
  kind        text        not null check (kind in ('pomo', 'stopwatch')),
  started_at  timestamptz not null,
  ended_at    timestamptz not null,
  seconds     integer     not null check (seconds between 1 and 86400),
  task_id     uuid references public.tasks(id) on delete set null,
  task_title  text,
  note        text check (note is null or char_length(note) <= 1000),
  created_at  timestamptz not null default now()
);
create index focus_records_user_started_idx on public.focus_records (user_id, started_at desc);

alter table public.focus_records enable row level security;
create policy focus_owner on public.focus_records for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());
grant select, insert, update, delete on public.focus_records to authenticated;
grant select, insert, update, delete on public.focus_records to service_role;
