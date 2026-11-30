// Weekly report metrics from user-logged stats (plan §3.1 #11).

export type ReportPost = {
  publicationId: string;
  publishedAt: Date;
  hook: string;
  pillar: string | null;
  format: string | null;
  impressions: number;
  reactions: number;
  comments: number;
  reshares: number;
};

export type WeeklyMetrics = {
  weekStart: string;
  posts: number;
  impressions: number;
  reactions: number;
  comments: number;
  reshares: number;
  engagementRate: number; // (reactions+comments+reshares)/impressions
  bestPost: { hook: string; impressions: number } | null;
  formatLeaderboard: { name: string; posts: number; avgImpressions: number }[];
  pillarLeaderboard: { name: string; posts: number; avgImpressions: number }[];
  streakWeeks: number;
};

function leaderboard(posts: ReportPost[], key: "pillar" | "format") {
  const m = new Map<string, { posts: number; imp: number }>();
  for (const p of posts) {
    const k = p[key] ?? "Unassigned";
    const cur = m.get(k) ?? { posts: 0, imp: 0 };
    cur.posts++;
    cur.imp += p.impressions;
    m.set(k, cur);
  }
  return [...m.entries()]
    .map(([name, v]) => ({ name, posts: v.posts, avgImpressions: Math.round(v.imp / v.posts) }))
    .sort((a, b) => b.avgImpressions - a.avgImpressions);
}

/** Consecutive weeks (ending with this one) with at least one post. */
export function streakWeeks(weekStartsWithPosts: string[], currentWeekStart: string): number {
  const set = new Set(weekStartsWithPosts);
  let n = 0;
  const d = new Date(`${currentWeekStart}T00:00:00Z`);
  while (set.has(d.toISOString().slice(0, 10))) {
    n++;
    d.setUTCDate(d.getUTCDate() - 7);
  }
  return n;
}

export function computeWeeklyMetrics(weekStart: string, posts: ReportPost[], weekStartsWithPosts: string[]): WeeklyMetrics {
  const sum = (k: "impressions" | "reactions" | "comments" | "reshares") => posts.reduce((s, p) => s + p[k], 0);
  const impressions = sum("impressions");
  const reactions = sum("reactions");
  const comments = sum("comments");
  const reshares = sum("reshares");
  const best = posts.reduce<ReportPost | null>((b, p) => (!b || p.impressions > b.impressions ? p : b), null);
  return {
    weekStart,
    posts: posts.length,
    impressions,
    reactions,
    comments,
    reshares,
    engagementRate: impressions ? Number(((reactions + comments + reshares) / impressions).toFixed(4)) : 0,
    bestPost: best ? { hook: best.hook, impressions: best.impressions } : null,
    formatLeaderboard: leaderboard(posts, "format"),
    pillarLeaderboard: leaderboard(posts, "pillar"),
    streakWeeks: streakWeeks(weekStartsWithPosts, weekStart),
  };
}

/** Prefer the latest checkpoint the user logged (7d > 24h > 3h > 1h). */
export function latestSnapshot<T extends { checkpoint: string }>(snaps: T[]): T | null {
  const order = ["7d", "24h", "3h", "1h"];
  for (const c of order) {
    const s = snaps.find((x) => x.checkpoint === c);
    if (s) return s;
  }
  return null;
}
