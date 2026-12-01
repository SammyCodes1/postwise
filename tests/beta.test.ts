import { afterEach, describe, expect, it, vi } from "vitest";
import { basePlan, BETA_PLAN, betaCaps, checkLimit, isFreeBeta, planOf, type Usage } from "@/lib/plans";

const zero: Usage = { draftsThisWeek: 0, sources: 0, copilotThisMonth: 0, llmCallsThisWeek: 0, publishedToday: 0, researchThisWeek: 0 };

afterEach(() => vi.unstubAllEnvs());

describe("FREE_BETA flag", () => {
  it("is off unless explicitly true", () => {
    expect(isFreeBeta({})).toBe(false);
    expect(isFreeBeta({ FREE_BETA: "" })).toBe(false);
    expect(isFreeBeta({ FREE_BETA: "false" })).toBe(false);
    expect(isFreeBeta({ FREE_BETA: "0" })).toBe(false);
    expect(isFreeBeta({ FREE_BETA: "true" })).toBe(true);
    expect(isFreeBeta({ FREE_BETA: " TRUE " })).toBe(true);
    expect(isFreeBeta({ FREE_BETA: "1" })).toBe(true);
  });
  it("reads process.env by default", () => {
    vi.stubEnv("FREE_BETA", "true");
    expect(isFreeBeta()).toBe(true);
    expect(planOf("free")).toBe(BETA_PLAN);
    vi.stubEnv("FREE_BETA", "false");
    expect(isFreeBeta()).toBe(false);
    expect(planOf("free").label).toBe("Free");
  });
});

describe("beta plan (on)", () => {
  it("overrides every stored plan", () => {
    for (const id of ["free", "creator", "pro", null, "junk"]) expect(planOf(id, true)).toBe(BETA_PLAN);
  });
  it("has the agreed shape", () => {
    expect(BETA_PLAN).toMatchObject({ apiPublishing: true, images: true, maxSources: null, maxDailyPosts: 1, draftsPerWeek: null, researchPerWeek: 5, llmCallsPerWeek: 100, copilotPerMonth: 30, beta: true });
    expect(betaCaps().map((c) => c.value)).toEqual(["1", "5", "100", "30"]);
  });
  it("unlocks paid features for a free profile", () => {
    expect(checkLimit("free", "api_publish", zero, 1, true).ok).toBe(true);
    expect(checkLimit("free", "image", zero, 1, true).ok).toBe(true);
    expect(checkLimit("free", "source", { ...zero, sources: 50 }, 1, true).ok).toBe(true);
    expect(checkLimit("free", "draft", { ...zero, draftsThisWeek: 500 }, 1, true).ok).toBe(true);
  });
  it("enforces fair-use caps without upgrade prompts", () => {
    const cases: [Parameters<typeof checkLimit>[1], Usage][] = [
      ["research", { ...zero, researchThisWeek: 5 }],
      ["llm", { ...zero, llmCallsThisWeek: 100 }],
      ["draft", { ...zero, llmCallsThisWeek: 100 }],
      ["copilot", { ...zero, copilotThisMonth: 30 }],
    ];
    for (const [action, usage] of cases) {
      const r = checkLimit("free", action, usage, 1, true);
      expect(r.ok, action).toBe(false);
      if (!r.ok) {
        expect(r.upgrade).toBe(false);
        expect(r.reason).toMatch(/fair-use/i);
        expect(r.reason).not.toMatch(/upgrade|paid plan|Free beta plan/i);
      }
    }
    expect(checkLimit("free", "research", { ...zero, researchThisWeek: 4 }, 1, true).ok).toBe(true);
    expect(checkLimit("free", "copilot", { ...zero, copilotThisMonth: 29 }, 1, true).ok).toBe(true);
  });
  it("caps publishing at 1 a day even for pro profiles or a higher personal cap", () => {
    expect(checkLimit("pro", "api_publish", { ...zero, publishedToday: 1 }, 3, true)).toMatchObject({ ok: false, upgrade: false });
    expect(checkLimit("pro", "api_publish", zero, 3, true).ok).toBe(true);
  });
});

describe("beta off: normal plans unchanged", () => {
  it("uses the stored plan", () => {
    expect(planOf("creator", false).label).toBe("Creator");
    expect(planOf(null, false).label).toBe("Free");
    expect(basePlan("pro").label).toBe("Pro");
  });
  it("keeps free-plan limits and upgrade prompts", () => {
    expect(checkLimit("free", "api_publish", zero, 1, false)).toMatchObject({ ok: false, upgrade: true });
    expect(checkLimit("free", "image", zero, 1, false)).toMatchObject({ ok: false, upgrade: true });
    expect(checkLimit("free", "source", { ...zero, sources: 1 }, 1, false)).toMatchObject({ ok: false, upgrade: true });
    expect(checkLimit("free", "draft", { ...zero, draftsThisWeek: 3 }, 1, false)).toMatchObject({ ok: false, upgrade: true });
    expect(checkLimit("pro", "api_publish", { ...zero, publishedToday: 2 }, 3, false).ok).toBe(true);
  });
});
