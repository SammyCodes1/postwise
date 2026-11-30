-- Postwise core schema (plan §4). Every tenant table carries user_id and has
-- Row Level Security with user_id = auth.uid(). Times are timestamptz (UTC).

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  email text,
  avatar_url text,
  timezone text not null default 'Africa/Lagos',
  plan text not null default 'free' check (plan in ('free', 'creator', 'pro')),
  daily_post_cap int not null default 1 check (daily_post_cap between 1 and 3),
  onboarding_done boolean not null default false,
  paused boolean not null default false,
  paused_reason text,
  consented_at timestamptz,
  account_ok_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- ---------------------------------------------------------------------------
-- LinkedIn connections (tokens are AES-256-GCM encrypted at the app layer)
-- app = 'share' (w_member_social) or 'cm' (Community Management, later)
-- ---------------------------------------------------------------------------
create table public.linkedin_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null default 'share' check (app in ('share', 'cm')),
  person_urn text not null,
  scopes text[] not null default '{}',
  access_token_enc text not null,
  token_expires_at timestamptz not null,
  refresh_token_enc text,
  refresh_expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'expiring', 'revoked', 'error')),
  last_error text,
  consecutive_failures int not null default 0,
  reminder_50_sent_at timestamptz,
  reminder_57_sent_at timestamptz,
  connected_at timestamptz not null default now(),
  unique (user_id, app)
);

-- ---------------------------------------------------------------------------
-- Voice
-- ---------------------------------------------------------------------------
create table public.voice_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  sample_posts text[] not null default '{}',
  tone jsonb not null default '{}'::jsonb,
  audience text,
  do_words text[] not null default '{}',
  dont_words text[] not null default '{}',
  emoji_policy text not null default 'light' check (emoji_policy in ('none', 'light', 'heavy')),
  cta_style text,
  style_summary text,
  style_card jsonb,
  updated_at timestamptz not null default now()
);

-- Edits the user makes to drafts (feedback loop for the style card, §5.1.4)
create table public.draft_edits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  draft_id uuid not null,
  before_text text not null,
  after_text text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Sources and facts
-- ---------------------------------------------------------------------------
create table public.sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('github', 'resume', 'cert', 'manual', 'url')),
  title text not null,
  uri text,
  storage_path text,
  raw_text text,
  verified_by_user boolean not null default false,
  fetched_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.source_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete cascade,
  fact_text text not null,
  fact_type text not null check (fact_type in ('project', 'skill', 'metric', 'role', 'cert', 'date')),
  evidence_excerpt text,
  evidence_locator text,
  embedding extensions.vector(768),
  confidence real not null default 0.5 check (confidence between 0 and 1),
  user_confirmed boolean not null default false,
  created_at timestamptz not null default now()
);
create index source_facts_user_idx on public.source_facts (user_id);

-- ---------------------------------------------------------------------------
-- Content planning
-- ---------------------------------------------------------------------------
create table public.pillars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  weight int not null default 1 check (weight between 1 and 10),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Global catalogue (not tenant data): readable by everyone, written by migrations.
create table public.formats (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  template_prompt text not null,
  requires_media boolean not null default false
);

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pillar_id uuid references public.pillars (id) on delete set null,
  format_id uuid references public.formats (id) on delete set null,
  variant_group uuid,
  topic_key text,
  topic_text text,
  topic_embedding extensions.vector(768),
  hook text not null default '',
  body text not null default '',
  hashtags text[] not null default '{}',
  article_url text,
  media_path text,
  status text not null default 'drafted' check (status in
    ('idea', 'drafted', 'needs_proof', 'ready', 'approved', 'scheduled', 'published', 'rejected', 'failed')),
  factcheck_status text check (factcheck_status in ('pass', 'warn', 'fail')),
  approved_at timestamptz,
  scheduled_for timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index drafts_user_status_idx on public.drafts (user_id, status);
create index drafts_due_idx on public.drafts (status, scheduled_for) where status = 'scheduled';

alter table public.draft_edits
  add constraint draft_edits_draft_fk foreign key (draft_id) references public.drafts (id) on delete cascade;

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  draft_id uuid not null references public.drafts (id) on delete cascade,
  claim_text text not null,
  claim_type text not null check (claim_type in ('fact', 'metric', 'date', 'opinion', 'general')),
  verdict text not null check (verdict in ('supported', 'unsupported', 'contradicted', 'opinion')),
  source_fact_ids uuid[] not null default '{}',
  explanation text,
  evidence_excerpt text,
  resolved_by_user text check (resolved_by_user in ('edited', 'proof_added', 'removed')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Publishing and stats
-- ---------------------------------------------------------------------------
create table public.publications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  draft_id uuid references public.drafts (id) on delete set null,
  linkedin_post_urn text,
  post_url text,
  published_via text not null check (published_via in ('api', 'manual')),
  published_at timestamptz not null default now(),
  api_response_code int,
  error text
);
create index publications_user_time_idx on public.publications (user_id, published_at desc);

create table public.stats_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  publication_id uuid not null references public.publications (id) on delete cascade,
  checkpoint text not null check (checkpoint in ('1h', '3h', '24h', '7d')),
  impressions int check (impressions >= 0),
  members_reached int check (members_reached >= 0),
  reactions int check (reactions >= 0),
  comments int check (comments >= 0),
  reshares int check (reshares >= 0),
  saves int check (saves >= 0),
  link_clicks int check (link_clicks >= 0),
  source text not null default 'user' check (source in ('user', 'ocr', 'api')),
  captured_at timestamptz not null default now(),
  unique (publication_id, checkpoint, source)
);

create table public.comment_assists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  publication_id uuid references public.publications (id) on delete set null,
  comment_text text not null,
  comment_url text,
  label text check (label in ('genuine', 'question', 'spam', 'hostile', 'offer')),
  reply_drafts text[] not null default '{}',
  chosen_reply text,
  status text not null default 'new' check (status in ('new', 'drafted', 'replied', 'dismissed')),
  created_at timestamptz not null default now(),
  purge_after timestamptz not null default (now() + interval '48 hours')
);

create table public.engage_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  profile_url text,
  why text,
  topics text[] not null default '{}',
  last_engaged_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table public.outreach_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  engage_target_id uuid references public.engage_targets (id) on delete set null,
  source_post_text text not null,
  comment_drafts text[] not null default '{}',
  status text not null default 'drafted' check (status in ('drafted', 'used', 'dismissed')),
  created_at timestamptz not null default now()
);

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  metrics jsonb not null default '{}'::jsonb,
  image_path text,
  delivered_via text,
  created_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create table public.rotation_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  draft_id uuid references public.drafts (id) on delete set null,
  pillar_id uuid,
  format_id uuid,
  topic_key text,
  topic_text text,
  topic_embedding extensions.vector(768),
  published_at timestamptz not null default now()
);
create index rotation_log_user_time_idx on public.rotation_log (user_id, published_at desc);

create table public.safety_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('api_401', 'api_403', 'api_429', 'publish_fail', 'user_pause', 'token_expiring', 'token_expired')),
  detail text,
  action_taken text check (action_taken in ('paused', 'backoff', 'notified')),
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null default 'paystack' check (provider in ('paystack')),
  plan text not null check (plan in ('free', 'creator', 'pro')),
  status text not null,
  current_period_end timestamptz,
  provider_ref text,
  provider_customer text,
  email_token text,
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  actor text not null check (actor in ('user', 'system')),
  action text not null,
  target text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_user_time_idx on public.audit_log (user_id, created_at desc);

-- LLM call ledger for plan limits (§6.2 "per-tier token budgets and hard caps")
create table public.llm_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('draft', 'factcheck', 'style', 'extract', 'comment', 'outreach', 'ocr', 'report', 'embed')),
  created_at timestamptz not null default now()
);
create index llm_usage_user_time_idx on public.llm_usage (user_id, created_at desc);
