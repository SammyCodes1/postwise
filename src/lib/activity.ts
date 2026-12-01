// Pure aggregations over the user's own posts and the stats they logged by hand.
// Feeds the dashboard heatmap/sparklines and the analytics charts.
import { addDays, dayKey } from "./calendar";
import { tzOffsetMs, weekStart } from "./time";

export type ActivityPost = {
  publishedAt: string;
  hook: string;
  pillar: string | null;
  /** null when no stats were logged for the post */
  impressions: number | null;
  reactions: number;
  comments: number;
  reshares: number;
};

/** Posts per local day for the last `days` days, oldest first (today last). */
export function dailyHeat(posts: Pick<ActivityPost, "publishedAt">[], now: Date, tz: string, days = 28): { day: string; count: number }[] {
  const today = dayKey(now, tz);
  const counts = new Map<string, number>();
  for (const p of posts) counts.set(dayKey(p.publishedAt, tz), (counts.get(dayKey(p.publishedAt, tz)) ?? 0) + 1);
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - days + 1);
    return { day, count: counts.get(day) ?? 0 };
  });
}

export type WeekPoint = { weekStart: string; posts: number; impressions: number; engagement: number; logged: number };

/** Weekly totals for the last `weeks` weeks (Monday starts), oldest first. Only logged stats count toward impressions/engagement. */
export function weeklySeries(posts: ActivityPost[], now: Date, tz: string, weeks = 8): WeekPoint[] {
  const current = weekStart(now, tz);
  const out: WeekPoint[] = Array.from({ length: weeks }, (_, i) => ({ weekStart: addDays(current, (i - weeks + 1) * 7), posts: 0, impressions: 0, engagement: 0, logged: 0 }));
  const idx = new Map(out.map((w, i) => [w.weekStart, i]));
  for (const p of posts) {
    const i = idx.get(weekStart(new Date(p.publishedAt), tz));
    if (i === undefined) continue;
    out[i].posts++;
    if (p.impressions !== null) {
      out[i].logged++;
      out[i].impressions += p.impressions;
      out[i].engagement += p.reactions + p.comments + p.reshares;
    }
  }
  return out;
}

/** Percentage change between the last two points (null when there's no baseline). */
export function trend(values: number[]): number | null {
  if (values.length < 2) return null;
  const a = values[values.length - 2];
  const b = values[values.length - 1];
  if (!a) return null;
  return Math.round(((b - a) / a) * 100);
}

export const SLOT_BUCKETS = [
  { key: "morning", label: "06–11", from: 6, to: 11 },
  { key: "midday", label: "11–14", from: 11, to: 14 },
  { key: "afternoon", label: "14–18", from: 14, to: 18 },
  { key: "evening", label: "18–23", from: 18, to: 23 },
] as const;

/** Average logged impressions by weekday (Mon=0) and time bucket. Cells without logged posts are null. */
export function slotHeat(posts: ActivityPost[], tz: string): (number | null)[][] {
  const sums = Array.from({ length: 7 }, () => SLOT_BUCKETS.map(() => ({ n: 0, imp: 0 })));
  for (const p of posts) {
    if (p.impressions === null) continue;
    const d = new Date(p.publishedAt);
    const local = new Date(d.getTime() + tzOffsetMs(d, tz));
    const dow = (local.getUTCDay() + 6) % 7;
    const h = local.getUTCHours();
    const b = SLOT_BUCKETS.findIndex((s) => h >= s.from && h < s.to);
    if (b === -1) continue;
    sums[dow][b].n++;
    sums[dow][b].imp += p.impressions;
  }
  return sums.map((row) => row.map((c) => (c.n ? Math.round(c.imp / c.n) : null)));
}

/** Posts and average logged impressions per pillar, best first. */
export function pillarBreakdown(posts: ActivityPost[]): { name: string; posts: number; avgImpressions: number | null }[] {
  const m = new Map<string, { posts: number; n: number; imp: number }>();
  for (const p of posts) {
    const k = p.pillar ?? "Unassigned";
    const c = m.get(k) ?? { posts: 0, n: 0, imp: 0 };
    c.posts++;
    if (p.impressions !== null) {
      c.n++;
      c.imp += p.impressions;
    }
    m.set(k, c);
  }
  return [...m.entries()]
    .map(([name, c]) => ({ name, posts: c.posts, avgImpressions: c.n ? Math.round(c.imp / c.n) : null }))
    .sort((a, b) => (b.avgImpressions ?? -1) - (a.avgImpressions ?? -1));
}
