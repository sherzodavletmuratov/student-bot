-- Run ONCE in the Supabase SQL editor, after deploying the `tick` function.
-- Replace the two placeholders. This file is a template: never commit real values.
--
-- Prerequisites (Dashboard -> Database -> Extensions): enable pg_cron and pg_net.

select vault.create_secret('https://<PROJECT_REF>.supabase.co', 'project_url');
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

-- Every minute: sends the 06:00 plan (once per day) and due "first 5 minutes" reminders.
select cron.schedule(
  'vazifa-bot-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);

-- To inspect:  select * from cron.job;   select * from cron.job_run_details order by start_time desc limit 10;
-- To remove:   select cron.unschedule('vazifa-bot-tick');
