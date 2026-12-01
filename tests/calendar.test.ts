import { describe, expect, it } from "vitest";
import { dailyHeat, pillarBreakdown, slotHeat, trend, weeklySeries, type ActivityPost } from "@/lib/activity";
import { addDays, dayHasRoom, dayKey, gridDays, moveToDay, type CalItem } from "@/lib/calendar";
import { draftColumn } from "@/lib/editor";
import { sampleActivity } from "@/lib/sample";

const tz = "Africa/Lagos";
const now = new Date("2026-12-01T09:00:00Z"); // Tuesday

describe("calendar grid", () => {
  it("week view starts on Monday and covers 2 weeks", () => {
    const d = gridDays(now, tz, "week");
    expect(d[0]).toBe("2026-11-30");
    expect(d).toHaveLength(14);
  });
  it("month view covers the whole month in whole weeks", () => {
    const d = gridDays(now, tz, "month");
    expect(d.length % 7).toBe(0);
    expect(d).toContain("2026-12-01");
    expect(d).toContain("2026-12-31");
    expect(new Date(`${d[0]}T00:00:00Z`).getUTCDay()).toBe(1);
  });
  it("uses the local day, not UTC", () => {
    expect(dayKey("2026-12-01T23:30:00Z", tz)).toBe("2026-12-02");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("keeps the time of day when moving to another day", () => {
    expect(moveToDay("2026-12-02T07:30:00Z", "2026-12-05", tz)).toBe("2026-12-05T08:30");
  });
  it("enforces the daily cap, ignoring the post being moved and manual posts", () => {
    const items: CalItem[] = [
      { id: "a", when: "2026-12-03T07:30:00Z", hook: "", kind: "scheduled" },
      { id: "m", when: "2026-12-03T10:00:00Z", hook: "", kind: "published", via: "manual" },
    ];
    expect(dayHasRoom(items, "2026-12-03", tz, 1)).toEqual({ ok: false, used: 1 });
    expect(dayHasRoom(items, "2026-12-03", tz, 1, "a").ok).toBe(true);
    expect(dayHasRoom(items, "2026-12-03", tz, 2).ok).toBe(true);
  });
});

describe("activity aggregations", () => {
  const posts: ActivityPost[] = [
    { publishedAt: "2026-12-01T07:30:00Z", hook: "a", pillar: "Postgres", impressions: 1000, reactions: 30, comments: 5, reshares: 1 },
    { publishedAt: "2026-11-24T07:30:00Z", hook: "b", pillar: "Postgres", impressions: 500, reactions: 10, comments: 0, reshares: 0 },
    { publishedAt: "2026-11-25T16:00:00Z", hook: "c", pillar: null, impressions: null, reactions: 0, comments: 0, reshares: 0 },
  ];
  it("counts posts per local day, today last", () => {
    const h = dailyHeat(posts, now, tz, 28);
    expect(h).toHaveLength(28);
    expect(h[27]).toEqual({ day: "2026-12-01", count: 1 });
  });
  it("sums only logged stats per week", () => {
    const w = weeklySeries(posts, now, tz, 2);
    expect(w.map((x) => x.weekStart)).toEqual(["2026-11-23", "2026-11-30"]);
    expect(w[0]).toMatchObject({ posts: 2, impressions: 500, logged: 1 });
    expect(w[1]).toMatchObject({ posts: 1, impressions: 1000, engagement: 36 });
    expect(trend([500, 1000])).toBe(100);
    expect(trend([0, 10])).toBeNull();
  });
  it("averages impressions by weekday and time slot", () => {
    const g = slotHeat(posts, tz);
    expect(g[1][0]).toBe(750); // Tuesdays 08:30 local
    expect(g[2][2]).toBeNull(); // logged nothing
  });
  it("ranks pillars by average logged impressions", () => {
    expect(pillarBreakdown(posts)).toEqual([
      { name: "Postgres", posts: 2, avgImpressions: 750 },
      { name: "Unassigned", posts: 1, avgImpressions: null },
    ]);
  });
  it("sample activity is in the past and partly unlogged", () => {
    const a = sampleActivity(now.getTime());
    expect(a.every((p) => Date.parse(p.publishedAt) < now.getTime())).toBe(true);
    expect(a.some((p) => p.impressions === null)).toBe(true);
  });
});

describe("draft board columns", () => {
  it("puts drafts in the right column", () => {
    expect(draftColumn({ status: "ready", factcheck_status: "pass", profile_check: "aligned" }, true)).toBe("review");
    expect(draftColumn({ status: "ready", factcheck_status: "pass", profile_check: "off_tone" }, true)).toBe("blocked");
    expect(draftColumn({ status: "needs_proof", factcheck_status: "warn", profile_check: "aligned" }, true)).toBe("blocked");
    expect(draftColumn({ status: "scheduled", factcheck_status: "pass", profile_check: "aligned" }, true)).toBe("scheduled");
    expect(draftColumn({ status: "published", factcheck_status: "pass", profile_check: "aligned" }, true)).toBe("published");
    expect(draftColumn({ status: "rejected", factcheck_status: "pass", profile_check: "aligned" }, true)).toBe("rejected");
  });
});
