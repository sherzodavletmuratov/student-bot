-- "Izlanish" (explore): a time-boxed experiment. When its deadline comes the bot asks for a verdict.
alter table public.tasks drop constraint if exists tasks_kind_check;
alter table public.tasks add constraint tasks_kind_check
  check (kind in ('oneoff', 'goal', 'habit', 'learn', 'explore'));
alter table public.tasks add column if not exists outcome text;
alter table public.tasks add column if not exists explore_asked_on date;
