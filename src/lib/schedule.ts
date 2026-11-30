import { tzOffsetMs } from "./time";

// Slot suggestions from the user's OWN logged stats (plan §5.7). No LinkedIn
// "best time" API is used.

export type PostPerf = { publishedAt: Date; impressions: number };

export const DEFAULT_SLOTS = [8, 12, 17]; // local hours

export function suggestSlots(perf: PostPerf[], tz: string, n = 3): { hour: number; reason: string }[] {
  const byHour = new Map<number, { sum: number; count: number }>();
  for (const p of perf) {
    const h = new Date(p.publishedAt.getTime() + tzOffsetMs(p.publishedAt, tz)).getUTCHours();
    const cur = byHour.get(h) ?? { sum: 0, count: 0 };
    cur.sum += p.impressions;
    cur.count += 1;
    byHour.set(h, cur);
  }
  const ranked = [...byHour.entries()]
    .filter(([, v]) => v.count >= 2)
    .map(([hour, v]) => ({ hour, avg: v.sum / v.count, count: v.count }))
    .sort((a, b) => b.avg - a.avg)
    .slice(0, n)
    .map((x) => ({ hour: x.hour, reason: `Your posts at ${pad(x.hour)}:00 averaged ${Math.round(x.avg).toLocaleString()} impressions (${x.count} posts)` }));
  for (const h of DEFAULT_SLOTS) {
    if (ranked.length >= n) break;
    if (!ranked.some((r) => r.hour === h)) ranked.push({ hour: h, reason: "Starter slot until you have more stats" });
  }
  return ranked;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}
