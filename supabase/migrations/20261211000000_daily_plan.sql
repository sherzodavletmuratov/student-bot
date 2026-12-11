-- The daily plan is now stored, so it stays fixed during the day:
-- done tasks stay visible, and the plan can be reordered / extended by hand.
alter table public.tasks add column if not exists plan_on date;
alter table public.tasks add column if not exists plan_pos integer;
alter table public.bot_users add column if not exists plan_made_on date;
