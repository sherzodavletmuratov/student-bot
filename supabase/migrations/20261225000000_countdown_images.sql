-- Vazifam: Countdown (days left / days since) and task images. Only the owner login can use them.

create table public.countdowns (
  id            uuid primary key default gen_random_uuid(),
  user_id       bigint not null,
  title         text   not null check (char_length(title) between 1 and 120),
  kind          text   not null default 'other' check (kind in ('holiday', 'trial', 'exam', 'project', 'goal', 'task', 'other')),
  target_on     date   not null,
  repeat_yearly boolean not null default false,
  task_id       uuid references public.tasks(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index countdowns_user_idx on public.countdowns (user_id, target_on);

alter table public.countdowns enable row level security;
create policy countdowns_owner on public.countdowns for all to authenticated
  using (user_id = public.my_tg_id()) with check (user_id = public.my_tg_id());
grant select, insert, update, delete on public.countdowns to authenticated;
grant select, insert, update, delete on public.countdowns to service_role;

-- Task images: files live in a private bucket, paths are kept on the task.
alter table public.tasks add column if not exists images text[] not null default '{}';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-images', 'task-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- Each file sits under "<telegram id>/..." and only the owner can touch that folder.
create policy task_images_owner on storage.objects for all to authenticated
  using (bucket_id = 'task-images' and (storage.foldername(name))[1] = public.my_tg_id()::text)
  with check (bucket_id = 'task-images' and (storage.foldername(name))[1] = public.my_tg_id()::text);
