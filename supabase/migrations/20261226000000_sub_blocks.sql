-- Vazifam: inner tasks become Notion-style blocks. A checklist block is a real inner task
-- (done flag, deadline); the other kinds only structure the list.
alter table public.subtasks
  add column if not exists kind text     not null default 'todo' check (kind in ('todo', 'p', 'h', 'ul', 'ol', 'tg')),
  add column if not exists lvl  smallint not null default 0      check (lvl between 0 and 3);

-- A freshly opened block is empty until the user types in it.
alter table public.subtasks drop constraint if exists subtasks_title_check;
alter table public.subtasks add constraint subtasks_title_check check (char_length(title) between 0 and 200);
