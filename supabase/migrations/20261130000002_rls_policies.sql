-- Row Level Security, grants and integrity triggers.
-- Principle: deny by default. Browser-side (anon/authenticated) roles get only
-- the columns and verbs they need; everything sensitive (tokens, fact-check
-- verdicts, publications, subscriptions, safety events) is written by the
-- server with the service_role key, which bypasses RLS.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;

-- Enable RLS on every table in public.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- profiles: read own row; update only safe columns (never plan)
-- ---------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (display_name, timezone, daily_post_cap, onboarding_done, paused, paused_reason,
              consented_at, account_ok_confirmed_at) on public.profiles to authenticated;
create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- linkedin_connections: read status columns only; no token columns; no writes
-- ---------------------------------------------------------------------------
grant select (id, user_id, app, person_urn, scopes, token_expires_at, refresh_expires_at, status,
              last_error, consecutive_failures, connected_at) on public.linkedin_connections to authenticated;
create policy li_select_own on public.linkedin_connections for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Plain user-owned tables: full CRUD on own rows
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['voice_profiles', 'sources', 'pillars', 'engage_targets', 'comment_assists',
                           'outreach_drafts', 'weekly_reports'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = auth.uid())', t || '_sel', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = auth.uid())', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = auth.uid())', t || '_del', t);
  end loop;
end $$;

-- Cross-tenant reference guards (you can't point at someone else's rows)
create policy comment_assists_pub_guard on public.comment_assists as restrictive for all to authenticated
  using (true)
  with check (publication_id is null or exists (select 1 from public.publications p where p.id = publication_id and p.user_id = auth.uid()));
create policy outreach_target_guard on public.outreach_drafts as restrictive for all to authenticated
  using (true)
  with check (engage_target_id is null or exists (select 1 from public.engage_targets e where e.id = engage_target_id and e.user_id = auth.uid()));

-- source_facts: CRUD own, source must be own
grant select, insert, update, delete on public.source_facts to authenticated;
create policy facts_sel on public.source_facts for select to authenticated using (user_id = auth.uid());
create policy facts_ins on public.source_facts for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.sources s where s.id = source_id and s.user_id = auth.uid()));
create policy facts_upd on public.source_facts for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.sources s where s.id = source_id and s.user_id = auth.uid()));
create policy facts_del on public.source_facts for delete to authenticated using (user_id = auth.uid());

-- drafts: CRUD own (status transitions guarded by trigger below)
grant select, insert, update, delete on public.drafts to authenticated;
create policy drafts_sel on public.drafts for select to authenticated using (user_id = auth.uid());
create policy drafts_ins on public.drafts for insert to authenticated
  with check (user_id = auth.uid()
    and (pillar_id is null or exists (select 1 from public.pillars p where p.id = pillar_id and p.user_id = auth.uid())));
create policy drafts_upd on public.drafts for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and (pillar_id is null or exists (select 1 from public.pillars p where p.id = pillar_id and p.user_id = auth.uid())));
create policy drafts_del on public.drafts for delete to authenticated using (user_id = auth.uid() and status <> 'published');

-- draft_edits: read + append own
grant select, insert on public.draft_edits to authenticated;
create policy draft_edits_sel on public.draft_edits for select to authenticated using (user_id = auth.uid());
create policy draft_edits_ins on public.draft_edits for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.drafts d where d.id = draft_id and d.user_id = auth.uid()));

-- claims: verdicts are written by the server only; users may mark resolution
grant select on public.claims to authenticated;
grant update (resolved_by_user) on public.claims to authenticated;
create policy claims_sel on public.claims for select to authenticated using (user_id = auth.uid());
create policy claims_upd on public.claims for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- stats_snapshots: users enter their own numbers ('user' / 'ocr'); 'api' is server-only
grant select, insert, update, delete on public.stats_snapshots to authenticated;
create policy stats_sel on public.stats_snapshots for select to authenticated using (user_id = auth.uid());
create policy stats_ins on public.stats_snapshots for insert to authenticated
  with check (user_id = auth.uid() and source in ('user', 'ocr')
    and exists (select 1 from public.publications p where p.id = publication_id and p.user_id = auth.uid()));
create policy stats_upd on public.stats_snapshots for update to authenticated
  using (user_id = auth.uid() and source in ('user', 'ocr'))
  with check (user_id = auth.uid() and source in ('user', 'ocr')
    and exists (select 1 from public.publications p where p.id = publication_id and p.user_id = auth.uid()));
create policy stats_del on public.stats_snapshots for delete to authenticated using (user_id = auth.uid() and source in ('user', 'ocr'));

-- Read-only (server-written) tables
do $$
declare t text;
begin
  foreach t in array array['publications', 'rotation_log', 'safety_events', 'subscriptions'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = auth.uid())', t || '_sel', t);
  end loop;
end $$;

-- audit_log: read own; append own user-actor entries; never update/delete
grant select, insert on public.audit_log to authenticated;
create policy audit_sel on public.audit_log for select to authenticated using (user_id = auth.uid());
create policy audit_ins on public.audit_log for insert to authenticated with check (user_id = auth.uid() and actor = 'user');

-- llm_usage: read own; append own; never delete (limits can't be reset)
grant select, insert on public.llm_usage to authenticated;
create policy llm_usage_sel on public.llm_usage for select to authenticated using (user_id = auth.uid());
create policy llm_usage_ins on public.llm_usage for insert to authenticated with check (user_id = auth.uid());

-- formats: global catalogue, readable by all
grant select on public.formats to anon, authenticated;
create policy formats_read on public.formats for select to anon, authenticated using (true);

-- ===========================================================================
-- Triggers
-- ===========================================================================

-- New auth user -> profile row
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data ->> 'picture'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Plan-aware daily cap: free/creator 1 per day, pro up to 3 (plan §6.1)
create or replace function public.plan_max_daily_posts(p_plan text) returns int
language sql immutable as $$
  select case p_plan when 'pro' then 3 else 1 end
$$;

create or replace function public.profiles_guard() returns trigger
language plpgsql as $$
begin
  if new.daily_post_cap > public.plan_max_daily_posts(new.plan) then
    raise exception 'daily_post_cap % exceeds the % plan maximum of %', new.daily_post_cap, new.plan, public.plan_max_daily_posts(new.plan);
  end if;
  return new;
end $$;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.profiles_guard();

-- Downgrades clamp the cap (server changes plan)
create or replace function public.profiles_clamp_cap() returns trigger
language plpgsql as $$
begin
  if new.plan is distinct from old.plan then
    new.daily_post_cap := least(new.daily_post_cap, public.plan_max_daily_posts(new.plan));
  end if;
  return new;
end $$;
create trigger profiles_clamp_cap before update of plan on public.profiles
  for each row execute function public.profiles_clamp_cap();

-- "Pause everything" by the user is logged as a safety event
create or replace function public.profiles_log_pause() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.paused and not old.paused and auth.uid() is not null then
    insert into public.safety_events (user_id, type, detail, action_taken)
    values (new.id, 'user_pause', coalesce(new.paused_reason, 'Paused by user'), 'paused');
  end if;
  return new;
end $$;
create trigger profiles_log_pause after update of paused on public.profiles
  for each row execute function public.profiles_log_pause();

-- Draft integrity: human-in-the-loop state machine (plan §5.4, §5.5)
create or replace function public.drafts_guard() returns trigger
language plpgsql as $$
declare
  is_client boolean := current_user in ('authenticated', 'anon');
  content_changed boolean;
begin
  new.updated_at := now();

  if tg_op = 'INSERT' then
    if is_client then
      if new.status not in ('idea', 'drafted') then
        raise exception 'new drafts must start as idea or drafted';
      end if;
      new.factcheck_status := null;
      new.approved_at := null;
      new.scheduled_for := null;
    end if;
    return new;
  end if;

  if not is_client then
    return new; -- server (service_role / definer functions) is trusted
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'cannot move drafts between users';
  end if;

  if new.factcheck_status is distinct from old.factcheck_status then
    raise exception 'fact-check results are written by the server only';
  end if;

  content_changed := (new.hook, new.body, new.hashtags, coalesce(new.article_url, ''), coalesce(new.media_path, ''))
                     is distinct from
                     (old.hook, old.body, old.hashtags, coalesce(old.article_url, ''), coalesce(old.media_path, ''));

  if content_changed then
    if old.status = 'published' then
      raise exception 'published drafts cannot be edited';
    end if;
    -- Any edit invalidates the fact-check and the approval (§5.5)
    new.factcheck_status := null;
    new.approved_at := null;
    new.scheduled_for := null;
    new.status := case when old.status in ('approved', 'scheduled', 'ready', 'needs_proof', 'failed') then 'ready' else 'drafted' end;
    return new;
  end if;

  if new.status is distinct from old.status then
    if old.status = 'published' then
      raise exception 'published drafts are final';
    elsif new.status = 'drafted' and old.status in ('idea', 'rejected') then
      null;
    elsif new.status = 'approved' and old.status in ('ready', 'failed') then
      if old.factcheck_status is distinct from 'pass' then
        raise exception 'approve blocked: fact-check must pass first';
      end if;
      new.approved_at := now();
      new.scheduled_for := null;
    elsif new.status = 'approved' and old.status = 'scheduled' then
      new.scheduled_for := null; -- unschedule
    elsif new.status = 'scheduled' and old.status = 'approved' then
      if new.scheduled_for is null or new.scheduled_for < now() - interval '1 minute' then
        raise exception 'schedule time must be in the future';
      end if;
    elsif new.status = 'ready' and old.status in ('approved', 'scheduled') then
      new.approved_at := null; -- un-approve
      new.scheduled_for := null;
    elsif new.status = 'rejected' then
      new.approved_at := null;
      new.scheduled_for := null;
    else
      raise exception 'status change % -> % is not allowed', old.status, new.status;
    end if;
  elsif new.scheduled_for is distinct from old.scheduled_for then
    if new.status = 'scheduled' and (new.scheduled_for is null or new.scheduled_for < now() - interval '1 minute') then
      raise exception 'schedule time must be in the future';
    elsif new.status <> 'scheduled' then
      raise exception 'only scheduled drafts carry a schedule time';
    end if;
  end if;

  if new.approved_at is distinct from old.approved_at and new.status not in ('approved') and new.approved_at is not null then
    raise exception 'approved_at is managed by the system';
  end if;

  return new;
end $$;
create trigger drafts_guard before insert or update on public.drafts
  for each row execute function public.drafts_guard();

-- Approval / schedule audit trail: exact text, chosen time, user id (§5.5)
create or replace function public.drafts_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('approved', 'scheduled', 'published', 'failed', 'rejected') then
    insert into public.audit_log (user_id, actor, action, target, detail)
    values (
      new.user_id,
      case when auth.uid() is null then 'system' else 'user' end,
      'draft.' || new.status,
      new.id::text,
      jsonb_build_object(
        'from', old.status,
        'hook', new.hook,
        'body', new.body,
        'hashtags', to_jsonb(new.hashtags),
        'article_url', new.article_url,
        'media_path', new.media_path,
        'scheduled_for', new.scheduled_for,
        'factcheck_status', new.factcheck_status
      )
    );
  end if;
  return new;
end $$;
create trigger drafts_audit after update on public.drafts
  for each row execute function public.drafts_audit();

-- ===========================================================================
-- RPCs
-- ===========================================================================

-- "I posted it myself" (copy-paste mode): records a manual publication
create or replace function public.mark_published_manually(p_draft_id uuid, p_post_url text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  d public.drafts;
  pub_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select * into d from public.drafts where id = p_draft_id and user_id = auth.uid() for update;
  if not found then
    raise exception 'draft not found';
  end if;
  if d.status not in ('approved', 'scheduled') then
    raise exception 'only approved drafts can be marked as published';
  end if;
  if p_post_url is not null and p_post_url !~ '^https://(www\.)?linkedin\.com/' then
    raise exception 'post link must be a linkedin.com URL';
  end if;

  insert into public.publications (user_id, draft_id, post_url, published_via, published_at)
  values (d.user_id, d.id, p_post_url, 'manual', now())
  returning id into pub_id;

  update public.drafts set status = 'published', scheduled_for = null where id = d.id;

  insert into public.rotation_log (user_id, draft_id, pillar_id, format_id, topic_key, topic_text, topic_embedding, published_at)
  values (d.user_id, d.id, d.pillar_id, d.format_id, d.topic_key, d.topic_text, d.topic_embedding, now());

  return pub_id;
end $$;
grant execute on function public.mark_published_manually(uuid, text) to authenticated;

-- Vector retrieval over the caller's own facts (security invoker -> RLS applies)
create or replace function public.match_source_facts(query_embedding extensions.vector(768), match_count int default 8)
returns setof public.source_facts
language sql stable security invoker set search_path = public, extensions as $$
  select *
  from public.source_facts
  where user_id = auth.uid() and embedding is not null
  order by embedding operator(extensions.<=>) query_embedding
  limit greatest(1, least(match_count, 50))
$$;
grant execute on function public.match_source_facts(extensions.vector, int) to authenticated;

-- Purge pasted comments after 48h (plan §5.8). Called by cron (service role).
create or replace function public.purge_expired_comment_assists() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.comment_assists where purge_after < now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_expired_comment_assists() from public, anon, authenticated;

grant execute on function public.plan_max_daily_posts(text) to authenticated;
