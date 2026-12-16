-- Vazifam (web app): lists, tags, notes, due date/time, subtasks, and a
-- login that only the owner can use. The bot keeps working on the same tasks.

-- 1) Extra task fields (all optional, the bot ignores them).
alter table public.tasks
  add column if not exists notes    text,
  add column if not exists due_on   date,
  add column if not exists due_time time,
  add column if not exists tags     text[] not null default '{}';

-- 2) Lists
create table public.lists (
  id         uuid primary key default gen_random_uuid(),
  user_id    bigint not null,
  name       text   not null check (char_length(name) between 1 and 60),
  color      text   not null default '#0F766E',
  position   integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.tasks add column if not exists list_id uuid references public.lists(id) on delete set null;
create index tasks_due_idx  on public.tasks (user_id, due_on) where not done;
create index tasks_list_idx on public.tasks (list_id) where not done;

-- 3) Subtasks (separate table so the bot's task lists never show them)
create table public.subtasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    bigint not null,
  task_id    uuid   not null references public.tasks(id) on delete cascade,
  title      text   not null check (char_length(title) between 1 and 200),
  done       boolean not null default false,
  position   integer not null default 0,
  created_at timestamptz not null default now()
);
create index subtasks_task_idx on public.subtasks (task_id);

-- 4) Owner: maps the one Supabase login to the Telegram user id used by the bot.
create table public.app_owner (
  auth_id     uuid primary key,
  telegram_id bigint not null
);
alter table public.app_owner enable row level security;   -- no policies: no direct access
alter table public.lists     enable row level security;
alter table public.subtasks  enable row level security;

create or replace function public.my_tg_id() returns bigint
language sql stable security definer set search_path = public as $$
  select telegram_id from public.app_owner where auth_id = auth.uid()
$$;

-- The FIRST login claims the app (the bot's single user). Later logins get nothing.
create or replace function public.claim_owner() returns boolean
language plpgsql security definer set search_path = public as $$
declare tg bigint;
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from app_owner where auth_id = auth.uid()) then return true; end if;
  if exists (select 1 from app_owner) then return false; end if;
  select user_id into tg from bot_users limit 1;
  if tg is null then return false; end if;
  insert into app_owner (auth_id, telegram_id) values (auth.uid(), tg);
  return true;
end $$;

revoke all on function public.my_tg_id()     from public, anon;
revoke all on function public.claim_owner()  from public, anon;
grant execute on function public.my_tg_id()    to authenticated;
grant execute on function public.claim_owner() to authenticated;

-- 5) Row access: the owner sees only their own rows.
create policy tasks_owner    on public.tasks    for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());
create policy lists_owner    on public.lists    for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());
create policy subtasks_owner on public.subtasks for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.tasks, public.lists, public.subtasks to authenticated;
-- service_role (the bot) keeps full access to the new tables
grant select, insert, update, delete on public.lists, public.subtasks, public.app_owner to service_role;
