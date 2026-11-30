-- Scheduler (plan §2, §5.7): Supabase Cron (pg_cron) + pg_net call the app.
-- The app URL and the shared CRON_SECRET are read from Supabase Vault so no
-- secret ever lives in this repo. Create them once in the SQL editor:
--   select vault.create_secret('https://YOUR-APP.vercel.app', 'postwise_app_url');
--   select vault.create_secret('THE SAME VALUE AS CRON_SECRET', 'postwise_cron_secret');
-- Until both secrets exist the jobs are no-ops.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.postwise_call(p_path text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare
  app_url text;
  cron_secret text;
  req_id bigint;
begin
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'postwise_app_url';
  select decrypted_secret into cron_secret from vault.decrypted_secrets where name = 'postwise_cron_secret';
  if app_url is null or cron_secret is null then
    return null;
  end if;
  select net.http_post(
    url := rtrim(app_url, '/') || p_path,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || cron_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  ) into req_id;
  return req_id;
end $$;
revoke all on function public.postwise_call(text) from public, anon, authenticated;

-- Every minute: publish approved posts that are due (daily caps enforced in the app)
select cron.schedule('postwise-publish-due', '* * * * *', $$select public.postwise_call('/api/publish-due')$$);
-- Daily 03:15 UTC: reconnect reminders, weekly reports, CM snapshots (flagged)
select cron.schedule('postwise-daily', '15 3 * * *', $$select public.postwise_call('/api/cron/daily')$$);
-- Hourly: purge pasted comments older than 48h
select cron.schedule('postwise-purge-comments', '7 * * * *', $$select public.purge_expired_comment_assists()$$);
