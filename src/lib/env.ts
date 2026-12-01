// Central place to read configuration. Never log or render values from here;
// only booleans ("is this configured?") leave this module for the UI.

function has(v: string | undefined): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export const env = {
  appUrl: () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, ""),
  supabaseUrl: () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  serviceRoleKey: () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  linkedinClientId: () => process.env.LINKEDIN_CLIENT_ID ?? "",
  linkedinClientSecret: () => process.env.LINKEDIN_CLIENT_SECRET ?? "",
  linkedinApiVersion: () => process.env.LINKEDIN_API_VERSION || "202611",
  tokenKey: () => process.env.TOKEN_ENCRYPTION_KEY ?? "",
  openaiKey: () => process.env.OPENAI_API_KEY ?? "",
  // gpt-4o-mini shuts down on 2027-01-14; OpenAI names gpt-6-luna as its replacement.
  openaiModel: () => process.env.OPENAI_MODEL || "gpt-6-luna",
  // Optional stronger model for drafting; defaults to OPENAI_MODEL.
  openaiModelStrong: () => process.env.OPENAI_MODEL_STRONG || process.env.OPENAI_MODEL || "gpt-6-luna",
  // Model for topic research with the Responses API web_search tool (must support web_search).
  openaiResearchModel: () => process.env.OPENAI_RESEARCH_MODEL || "gpt-6-luna",
  openaiEmbedModel: () => process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small",
  githubToken: () => process.env.GITHUB_TOKEN ?? "",
  cronSecret: () => process.env.CRON_SECRET ?? "",
  paystackSecret: () => process.env.PAYSTACK_SECRET_KEY ?? "",
  paystackPlanCreator: () => process.env.PAYSTACK_PLAN_CREATOR ?? "",
  paystackPlanPro: () => process.env.PAYSTACK_PLAN_PRO ?? "",
  resendKey: () => process.env.RESEND_API_KEY ?? "",
  emailFrom: () => process.env.EMAIL_FROM ?? "",
  cmAnalyticsEnabled: () => process.env.FEATURE_CM_ANALYTICS === "true",
};

export const configured = {
  supabase: () => has(process.env.NEXT_PUBLIC_SUPABASE_URL) && has(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  serviceRole: () => configured.supabase() && has(process.env.SUPABASE_SERVICE_ROLE_KEY),
  linkedin: () => has(process.env.LINKEDIN_CLIENT_ID) && has(process.env.LINKEDIN_CLIENT_SECRET) && has(process.env.TOKEN_ENCRYPTION_KEY),
  ai: () => has(process.env.OPENAI_API_KEY),
  paystack: () => has(process.env.PAYSTACK_SECRET_KEY),
  email: () => has(process.env.RESEND_API_KEY) && has(process.env.EMAIL_FROM),
  cron: () => has(process.env.CRON_SECRET),
};

export type ConfigStatus = Record<keyof typeof configured, boolean>;

export function configStatus(): ConfigStatus {
  return {
    supabase: configured.supabase(),
    serviceRole: configured.serviceRole(),
    linkedin: configured.linkedin(),
    ai: configured.ai(),
    paystack: configured.paystack(),
    email: configured.email(),
    cron: configured.cron(),
  };
}

export class NotConfiguredError extends Error {
  constructor(public readonly feature: string) {
    super(`${feature} is not configured yet. Add the keys from .env.example to .env.local.`);
    this.name = "NotConfiguredError";
  }
}
