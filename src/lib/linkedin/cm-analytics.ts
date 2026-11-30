import { env } from "../env";
import { LINKEDIN_REST, LinkedInApiError } from "./api";

// Community Management API member post analytics (plan §1.3, v1.1).
// OFF by default: FEATURE_CM_ANALYTICS=false. Requires a separate, LinkedIn-
// approved CM app with r_member_postAnalytics. Development tier: 500 calls/app
// and 100 calls/member per 24h, so callers must stay within CM_DAILY_BUDGET.
// Exact query parameter encoding is UNCONFIRMED until we have access; verify
// against the docs for the pinned Linkedin-Version before enabling.

export const CM_CHECKPOINTS = [
  { checkpoint: "1h" as const, afterMs: 60 * 60_000 },
  { checkpoint: "3h" as const, afterMs: 3 * 60 * 60_000 },
  { checkpoint: "24h" as const, afterMs: 24 * 60 * 60_000 },
];

export const CM_DAILY_BUDGET = { perApp: 500, perMember: 100 };

export const CM_METRICS = ["IMPRESSION", "MEMBERS_REACHED", "REACTION", "COMMENT", "RESHARE"] as const;
type Metric = (typeof CM_METRICS)[number];

export function cmEnabled(): boolean {
  return env.cmAnalyticsEnabled();
}

/** Which checkpoints are due for a post published at `publishedAt`. */
export function dueCheckpoints(publishedAt: Date, existing: string[], now: Date = new Date()) {
  return CM_CHECKPOINTS.filter((c) => now.getTime() - publishedAt.getTime() >= c.afterMs && !existing.includes(c.checkpoint));
}

export async function fetchPostMetric(
  opts: { accessToken: string; postUrn: string; metric: Metric },
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const entity = opts.postUrn.startsWith("urn:li:share:") ? `(share:${encodeURIComponent(opts.postUrn)})` : `(ugc:${encodeURIComponent(opts.postUrn)})`;
  const url = `${LINKEDIN_REST}/memberCreatorPostAnalytics?q=entity&entity=${entity}&queryType=${opts.metric}&aggregation=TOTAL`;
  const res = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      "Linkedin-Version": env.linkedinApiVersion(),
      "X-Restli-Protocol-Version": "2.0.0",
    },
  });
  if (!res.ok) throw new LinkedInApiError(res.status, `CM analytics failed (${res.status})`);
  const data = (await res.json()) as { elements?: { count?: number }[] };
  return data.elements?.[0]?.count ?? 0;
}

export async function fetchPostSnapshot(accessToken: string, postUrn: string, fetchImpl: typeof fetch = fetch) {
  const out: Record<string, number> = {};
  for (const metric of CM_METRICS) {
    out[metric] = await fetchPostMetric({ accessToken, postUrn, metric }, fetchImpl);
  }
  return {
    impressions: out.IMPRESSION,
    members_reached: out.MEMBERS_REACHED,
    reactions: out.REACTION,
    comments: out.COMMENT,
    reshares: out.RESHARE,
  };
}
