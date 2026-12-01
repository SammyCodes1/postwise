-- Topic-driven drafts: the user names a topic, the server researches it on the
-- web (OpenAI Responses API + web_search) and stores concise findings with
-- source URLs as source_facts, so the fact-check can verify claims against them.

-- 1) Research sources + findings ------------------------------------------------
alter table public.sources drop constraint sources_type_check;
alter table public.sources add constraint sources_type_check
  check (type in ('github', 'resume', 'cert', 'manual', 'url', 'research'));

alter table public.source_facts drop constraint source_facts_fact_type_check;
alter table public.source_facts add constraint source_facts_fact_type_check
  check (fact_type in ('project', 'skill', 'metric', 'role', 'cert', 'date', 'finding'));

alter table public.source_facts
  add column origin text not null default 'user' check (origin in ('user', 'research')),
  add column source_url text check (source_url is null or source_url ~ '^https?://'),
  add column source_title text check (char_length(source_title) <= 300),
  add column topic text check (char_length(topic) <= 300);

-- Researched facts are never pre-confirmed and always carry their URL
alter table public.source_facts add constraint source_facts_research_shape
  check (origin <> 'research' or (fact_type = 'finding' and source_url is not null));

-- Only the server writes research findings (users can still read/delete them)
create or replace function public.source_facts_research_guard() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and new.origin = 'research' then
      raise exception 'research findings are written by the server only';
    end if;
    if tg_op = 'UPDATE' and (new.origin, new.source_url, new.fact_text, new.fact_type)
       is distinct from (old.origin, old.source_url, old.fact_text, old.fact_type) and old.origin = 'research' then
      raise exception 'research findings are written by the server only';
    end if;
    if tg_op = 'UPDATE' and new.origin is distinct from old.origin then
      raise exception 'origin cannot be changed';
    end if;
  end if;
  return new;
end $$;
create trigger source_facts_research_guard before insert or update on public.source_facts
  for each row execute function public.source_facts_research_guard();

-- 2) Drafts remember which research run they were built from ---------------------
alter table public.drafts
  add column research_source_id uuid references public.sources (id) on delete set null;
create index drafts_research_source_idx on public.drafts (research_source_id) where research_source_id is not null;

create policy drafts_research_guard on public.drafts as restrictive for all to authenticated
  using (true)
  with check (research_source_id is null or exists (
    select 1 from public.sources s where s.id = research_source_id and s.user_id = auth.uid() and s.type = 'research'));

-- 3) llm_usage: research kind ----------------------------------------------------
alter table public.llm_usage drop constraint llm_usage_kind_check;
alter table public.llm_usage add constraint llm_usage_kind_check
  check (kind in ('draft', 'factcheck', 'style', 'extract', 'comment', 'outreach', 'ocr', 'report', 'embed', 'profile', 'align', 'research'));
