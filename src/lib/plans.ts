// Plan tiers and limits (plan §6.1, §6.2). Prices are placeholders: confirm NGN
// prices in Paystack before launch.

export type PlanId = "free" | "creator" | "pro";

/**
 * FREE_BETA=true gives every user the "beta" plan below, whatever profiles.plan says.
 * Server-only flag (read at request time). Off unless explicitly set to true/1/yes/on.
 */
export function isFreeBeta(env: Record<string, string | undefined> = process.env): boolean {
  return /^(1|true|yes|on)$/i.test((env.FREE_BETA ?? "").trim());
}

export type PlanLimits = {
  label: string;
  priceUsd: number;
  apiPublishing: boolean; // one-tap publish / schedule via LinkedIn API
  maxDailyPosts: number;
  draftsPerWeek: number | null; // null = unlimited
  maxSources: number | null;
  copilotPerMonth: number | null;
  llmCallsPerWeek: number | null;
  researchPerWeek: number | null; // topic research runs (web search costs extra)
  images: boolean;
  weeklyReportImage: boolean;
  features: string[];
  beta?: boolean;
};

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    label: "Free",
    priceUsd: 0,
    apiPublishing: false,
    maxDailyPosts: 1,
    draftsPerWeek: 3,
    maxSources: 1,
    copilotPerMonth: 5,
    llmCallsPerWeek: 15,
    researchPerWeek: 2,
    images: false,
    weeklyReportImage: true,
    features: ["3 fact-checked drafts a week", "Copy-paste publishing", "2 researched topics a week", "1 source (GitHub or resume)", "Manual stats", "Basic weekly report"],
  },
  creator: {
    label: "Creator",
    priceUsd: 9,
    apiPublishing: true,
    maxDailyPosts: 1,
    draftsPerWeek: null,
    maxSources: null,
    copilotPerMonth: 30,
    llmCallsPerWeek: 250,
    researchPerWeek: 20,
    images: true,
    weeklyReportImage: true,
    features: ["1 approved post a day via one-tap publish", "All sources", "20 researched topics a week", "14-day rotation", "Comment & outreach co-pilot (30/mo)", "Weekly image report"],
  },
  pro: {
    label: "Pro",
    priceUsd: 19,
    apiPublishing: true,
    maxDailyPosts: 3,
    draftsPerWeek: null,
    maxSources: null,
    copilotPerMonth: null,
    llmCallsPerWeek: 800,
    researchPerWeek: 60,
    images: true,
    weeklyReportImage: true,
    features: ["Up to 3 approved posts a day", "Unlimited co-pilot", "60 researched topics a week", "Images", "Auto analytics once LinkedIn approves (CM API)"],
  },
};

/** Everything unlocked, with per-person fair-use caps that protect AI and research costs. */
export const BETA_PLAN: PlanLimits = {
  label: "Free beta",
  priceUsd: 0,
  apiPublishing: true,
  maxDailyPosts: 1,
  draftsPerWeek: null,
  maxSources: null,
  copilotPerMonth: 30,
  llmCallsPerWeek: 100,
  researchPerWeek: 5,
  images: true,
  weeklyReportImage: true,
  features: ["One-tap publish and scheduling via LinkedIn's official API", "Unlimited fact-checked drafts", "All proof sources (GitHub, resume, certificates, links)", "Images on posts", "Comment & outreach co-pilot", "Analytics, best-time slots and weekly report"],
  beta: true,
};

/** The paid/free tier stored on the profile, ignoring the beta flag (billing uses this). */
export function basePlan(id: string | null | undefined): PlanLimits {
  return PLANS[(id as PlanId) in PLANS ? (id as PlanId) : "free"];
}

/** The plan whose limits actually apply. Every limit check goes through this. */
export function planOf(id: string | null | undefined, beta: boolean = isFreeBeta()): PlanLimits {
  return beta ? BETA_PLAN : basePlan(id);
}

/** Fair-use caps shown to beta users (null = no cap). */
export function betaCaps(p: PlanLimits = BETA_PLAN): { label: string; value: string }[] {
  return [
    { label: "Approved posts a day", value: String(p.maxDailyPosts) },
    { label: "Researched topics a week", value: String(p.researchPerWeek) },
    { label: "AI calls a week (drafts, checks, quick edits)", value: String(p.llmCallsPerWeek) },
    { label: "Co-pilot assists a month", value: String(p.copilotPerMonth) },
  ];
}

export type LimitCheck = { ok: true } | { ok: false; reason: string; upgrade: boolean };

export type Usage = {
  draftsThisWeek: number;
  sources: number;
  copilotThisMonth: number;
  llmCallsThisWeek: number;
  publishedToday: number;
  researchThisWeek?: number;
};

export type Action = "draft" | "source" | "copilot" | "llm" | "api_publish" | "image" | "research";

export function checkLimit(plan: string, action: Action, usage: Usage, dailyCap = 1, beta: boolean = isFreeBeta()): LimitCheck {
  const p = planOf(plan, beta);
  // Beta users are never told to upgrade: they get a fair-use message instead.
  const over = (reason: string): LimitCheck =>
    p.beta ? { ok: false, reason: `${fairUse(reason)} Fair-use cap during the free beta; it resets automatically.`, upgrade: false } : { ok: false, reason, upgrade: true };
  switch (action) {
    case "draft":
      if (p.draftsPerWeek !== null && usage.draftsThisWeek >= p.draftsPerWeek) return over(`The ${p.label} plan includes ${p.draftsPerWeek} drafts a week.`);
      return checkLimit(plan, "llm", usage, dailyCap, beta);
    case "source":
      if (p.maxSources !== null && usage.sources >= p.maxSources) return over(`The ${p.label} plan includes ${p.maxSources} source.`);
      return { ok: true };
    case "copilot":
      if (p.copilotPerMonth !== null && usage.copilotThisMonth >= p.copilotPerMonth) return over(`The ${p.label} plan includes ${p.copilotPerMonth} co-pilot assists a month.`);
      return checkLimit(plan, "llm", usage, dailyCap, beta);
    case "llm":
      if (p.llmCallsPerWeek !== null && usage.llmCallsThisWeek >= p.llmCallsPerWeek) return over(`You've used this week's AI budget on the ${p.label} plan.`);
      return { ok: true };
    case "api_publish": {
      if (!p.apiPublishing) return over(`One-tap publishing is on paid plans. On ${p.label}, use "Copy and open LinkedIn".`);
      const cap = Math.min(dailyCap, p.maxDailyPosts);
      if (usage.publishedToday >= cap) return { ok: false, reason: `Daily cap reached (${cap} post${cap === 1 ? "" : "s"} a day).`, upgrade: false };
      return { ok: true };
    }
    case "image":
      return p.images ? { ok: true } : over("Images are on paid plans.");
    case "research": {
      if (p.researchPerWeek !== null && (usage.researchThisWeek ?? 0) >= p.researchPerWeek)
        return over(`The ${p.label} plan includes ${p.researchPerWeek} researched topic${p.researchPerWeek === 1 ? "" : "s"} a week.`);
      return checkLimit(plan, "draft", usage, dailyCap, beta);
    }
  }
}

function fairUse(reason: string): string {
  return reason.replace(/^The Free beta plan includes/, "The beta includes").replace(/ on the Free beta plan\./, " during the beta.");
}
