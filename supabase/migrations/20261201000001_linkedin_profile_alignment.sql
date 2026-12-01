-- LinkedIn profile import + profile-alignment gate.
-- LinkedIn OIDC gives no headline/About, so users import their LinkedIn data
-- export (Profile.csv, Shares.csv) or paste it. Drafts are then checked for
-- alignment with that profile, and approval needs aligned + fact-check pass.

-- 1) linkedin_profiles (owner-only) -----------------------------------------
create table public.linkedin_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  headline text check (char_length(headline) <= 500),
  about text check (char_length(about) <= 5000),
  recent_posts text[] not null default '{}',
  topics text[] not null default '{}',
  topics_source text check (topics_source in ('llm', 'heuristic', 'manual')),
  import_source text not null default 'manual' check (import_source in ('export', 'manual')),
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint linkedin_profiles_posts_max check (cardinality(recent_posts) <= 30),
  constraint linkedin_profiles_topics_max check (cardinality(topics) <= 15)
);

alter table public.linkedin_profiles enable row level security;
revoke all on public.linkedin_profiles from anon, authenticated;
grant select, insert, update, delete on public.linkedin_profiles to authenticated;
create policy linkedin_profiles_sel on public.linkedin_profiles for select to authenticated using (user_id = auth.uid());
create policy linkedin_profiles_ins on public.linkedin_profiles for insert to authenticated with check (user_id = auth.uid());
create policy linkedin_profiles_upd on public.linkedin_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy linkedin_profiles_del on public.linkedin_profiles for delete to authenticated using (user_id = auth.uid());

-- 2) Draft profile-check columns (server-written) ----------------------------
alter table public.drafts
  add column profile_check text check (profile_check in ('aligned', 'off_topic', 'off_tone')),
  add column profile_check_reason text check (char_length(profile_check_reason) <= 500),
  add column profile_checked_at timestamptz;

-- 3) llm_usage: new kinds -----------------------------------------------------
alter table public.llm_usage drop constraint llm_usage_kind_check;
alter table public.llm_usage add constraint llm_usage_kind_check
  check (kind in ('draft', 'factcheck', 'style', 'extract', 'comment', 'outreach', 'ocr', 'report', 'embed', 'profile', 'align'));

-- 4) Replace the draft state-machine trigger function ------------------------
-- Same rules as 20261130000002, plus:
--  * profile_check* are written by the server only
--  * any edit to text/link/image clears the profile check (like fact-check)
--  * approve requires profile_check = 'aligned' AND factcheck_status = 'pass'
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
      new.profile_check := null;
      new.profile_check_reason := null;
      new.profile_checked_at := null;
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

  if (new.profile_check, new.profile_check_reason, new.profile_checked_at)
     is distinct from (old.profile_check, old.profile_check_reason, old.profile_checked_at) then
    raise exception 'profile check results are written by the server only';
  end if;

  content_changed := (new.hook, new.body, new.hashtags, coalesce(new.article_url, ''), coalesce(new.media_path, ''))
                     is distinct from
                     (old.hook, old.body, old.hashtags, coalesce(old.article_url, ''), coalesce(old.media_path, ''));

  if content_changed then
    if old.status = 'published' then
      raise exception 'published drafts cannot be edited';
    end if;
    -- Any edit invalidates the fact-check, the profile check and the approval
    new.factcheck_status := null;
    new.profile_check := null;
    new.profile_check_reason := null;
    new.profile_checked_at := null;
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
      if old.profile_check is distinct from 'aligned' then
        raise exception 'approve blocked: profile check must be aligned first';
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
