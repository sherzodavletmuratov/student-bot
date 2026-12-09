-- Vazifa Bot: initial schema.
-- Row Level Security is ON and there are NO policies: the public (anon) API
-- can read nothing. Only the Edge Functions (service role) touch these tables.

create table public.tasks (
  id                  uuid primary key default gen_random_uuid(),
  user_id             bigint      not null,
  title               text        not null check (char_length(title) between 1 and 200),
  kind                text        not null check (kind in ('oneoff', 'goal', 'habit', 'learn')),
  -- 1 important+urgent, 2 not important+urgent, 3 important+not urgent, 4 neither
  quadrant            smallint    not null check (quadrant between 1 and 4),
  rank                integer     not null default 1000000,
  deadline            date,
  first_step          text,
  first_step_at       timestamptz,
  first_step_sent_at  timestamptz,
  skipped_on          date,
  skips               integer     not null default 0,
  done                boolean     not null default false,
  done_at             timestamptz,
  created_at          timestamptz not null default now()
);

create index tasks_open_idx on public.tasks (user_id, quadrant, rank) where not done;
create index tasks_first_step_idx on public.tasks (first_step_at) where not done and first_step_sent_at is null;

-- One in-progress "add task" conversation per user (the webhook is stateless).
create table public.sessions (
  user_id    bigint primary key,
  step       text        not null,
  draft      jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.bot_users (
  user_id      bigint primary key,
  plan_sent_on date
);

alter table public.tasks     enable row level security;
alter table public.sessions  enable row level security;
alter table public.bot_users enable row level security;
