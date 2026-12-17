-- Vazifam (web) uses tasks.due_on, the bot uses tasks.deadline. Keep them identical.
update public.tasks set due_on = deadline where due_on is null and deadline is not null;
update public.tasks set deadline = due_on where deadline is null and due_on is not null;

create or replace function public.sync_task_dates() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.due_on is null then new.due_on := new.deadline;
    elsif new.deadline is null then new.deadline := new.due_on;
    end if;
  else
    if new.due_on is distinct from old.due_on then new.deadline := new.due_on;
    elsif new.deadline is distinct from old.deadline then new.due_on := new.deadline;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tasks_sync_dates on public.tasks;
create trigger tasks_sync_dates before insert or update on public.tasks
  for each row execute function public.sync_task_dates();
