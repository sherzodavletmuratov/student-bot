-- Vazifam: habit tracker (habits + daily check-ins). Only the owner login can read/write.
create table public.habits (
  id         uuid primary key default gen_random_uuid(),
  user_id    bigint not null,
  name       text   not null check (char_length(name) between 1 and 80),
  color      text   not null default '#0F766E',
  created_at timestamptz not null default now()
);
create table public.habit_logs (
  habit_id uuid   not null references public.habits(id) on delete cascade,
  user_id  bigint not null,
  day      date   not null,
  primary key (habit_id, day)
);
create index habit_logs_day_idx on public.habit_logs (user_id, day);

alter table public.habits     enable row level security;
alter table public.habit_logs enable row level security;

create policy habits_owner     on public.habits     for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());
create policy habit_logs_owner on public.habit_logs for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());

grant select, insert, update, delete on public.habits, public.habit_logs to authenticated;
grant select, insert, update, delete on public.habits, public.habit_logs to service_role;
