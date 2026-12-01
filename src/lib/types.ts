export type Profile = {
  id: string;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  timezone: string;
  plan: "free" | "creator" | "pro";
  daily_post_cap: number;
  onboarding_done: boolean;
  paused: boolean;
  paused_reason: string | null;
  consented_at: string | null;
  account_ok_confirmed_at: string | null;
  created_at: string;
};

export type Draft = {
  id: string;
  user_id: string;
  pillar_id: string | null;
  format_id: string | null;
  variant_group: string | null;
  topic_key: string | null;
  topic_text: string | null;
  hook: string;
  body: string;
  hashtags: string[];
  article_url: string | null;
  media_path: string | null;
  status: "idea" | "drafted" | "needs_proof" | "ready" | "approved" | "scheduled" | "published" | "rejected" | "failed";
  factcheck_status: "pass" | "warn" | "fail" | null;
  profile_check: "aligned" | "off_topic" | "off_tone" | null;
  profile_check_reason: string | null;
  profile_checked_at: string | null;
  research_source_id: string | null;
  approved_at: string | null;
  scheduled_for: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type Claim = {
  id: string;
  draft_id: string;
  claim_text: string;
  claim_type: "fact" | "metric" | "date" | "opinion" | "general";
  verdict: "supported" | "unsupported" | "contradicted" | "opinion";
  source_fact_ids: string[];
  explanation: string | null;
  evidence_excerpt: string | null;
  resolved_by_user: string | null;
};

export type Source = {
  id: string;
  type: "github" | "resume" | "cert" | "manual" | "url" | "research";
  title: string;
  uri: string | null;
  storage_path: string | null;
  verified_by_user: boolean;
  fetched_at: string | null;
  created_at: string;
};

export type SourceFact = {
  id: string;
  source_id: string;
  fact_text: string;
  fact_type: "project" | "skill" | "metric" | "role" | "cert" | "date";
  evidence_excerpt: string | null;
  evidence_locator: string | null;
  confidence: number;
  user_confirmed: boolean;
  created_at: string;
};

export type Pillar = { id: string; name: string; description: string | null; weight: number; active: boolean };
export type Format = { id: string; key: string; label: string; template_prompt: string; requires_media: boolean };

export type Connection = {
  id: string;
  app: "share" | "cm";
  person_urn: string;
  scopes: string[];
  token_expires_at: string;
  status: "active" | "expiring" | "revoked" | "error";
  last_error: string | null;
  consecutive_failures: number;
  connected_at: string;
};

export type Publication = {
  id: string;
  draft_id: string | null;
  linkedin_post_urn: string | null;
  post_url: string | null;
  published_via: "api" | "manual";
  published_at: string;
  error: string | null;
};

export type StatsSnapshot = {
  id: string;
  publication_id: string;
  checkpoint: "1h" | "3h" | "24h" | "7d";
  impressions: number | null;
  members_reached: number | null;
  reactions: number | null;
  comments: number | null;
  reshares: number | null;
  saves: number | null;
  link_clicks: number | null;
  source: "user" | "ocr" | "api";
  captured_at: string;
};
