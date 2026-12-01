import { describe, expect, it } from "vitest";
import { isSampleId, sampleList, sampleScheduled } from "@/lib/sample";

describe("preview sample list", () => {
  const now = Date.parse("2026-12-01T09:00:00Z");
  it("has review drafts and scheduled drafts in the coming days", () => {
    const list = sampleList(now);
    expect(list.filter((d) => d.status === "ready")).toHaveLength(4);
    const sched = list.filter((d) => d.status === "scheduled");
    expect(sched).toHaveLength(2);
    for (const d of sched) {
      expect(Date.parse(d.scheduled_for!)).toBeGreaterThan(now);
      // Scheduled samples must have passed both gates, like real ones.
      expect(d.factcheck_status).toBe("pass");
      expect(d.profile_check).toBe("aligned");
      expect(d.approved_at).not.toBeNull();
    }
  });
  it("recognises sample ids", () => {
    expect(isSampleId("sample-researched")).toBe(true);
    expect(isSampleId("sample-sched-1")).toBe(true);
    expect(isSampleId("abc")).toBe(false);
    expect(sampleScheduled("sample-sched-2", now)?.scheduled_for).toBe("2026-12-04T11:00:00.000Z");
  });
});

import { onboardingStep } from "@/lib/onboarding";

describe("onboardingStep", () => {
  const none = { profile: false, voice: false, proof: false, pillars: false };
  it("starts at the first unfinished step", () => {
    expect(onboardingStep(none, undefined)).toBe("profile");
    expect(onboardingStep({ ...none, profile: true }, undefined)).toBe("voice");
    expect(onboardingStep({ profile: true, voice: true, proof: false, pillars: true }, undefined)).toBe("proof");
  });
  it("honours a valid ?step and ignores junk", () => {
    expect(onboardingStep(none, "pillars")).toBe("pillars");
    expect(onboardingStep(none, "admin")).toBe("profile");
    expect(onboardingStep(none, ["voice"])).toBe("profile");
  });
  it("is done when everything is done", () => {
    expect(onboardingStep({ profile: true, voice: true, proof: true, pillars: true }, undefined)).toBe("done");
  });
});
