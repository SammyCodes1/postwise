import { describe, expect, it } from "vitest";
import { checkQuickEdit, claimRanges, foldIndex, gateSteps, previewText } from "@/lib/editor";
import { canApprove } from "@/lib/profile";

describe("foldIndex", () => {
  it("returns full length for short posts", () => {
    expect(foldIndex("Short post.")).toBe(11);
  });
  it("cuts at the 3rd line break", () => {
    const t = "one\ntwo\nthree\nfour\nfive";
    expect(t.slice(0, foldIndex(t))).toBe("one\ntwo\nthree");
  });
  it("cuts long single paragraphs at a word boundary within the budget", () => {
    const t = "word ".repeat(80);
    const i = foldIndex(t, "desktop");
    expect(i).toBeLessThanOrEqual(210);
    expect(t[i]).toBe(" ");
    expect(foldIndex(t, "mobile")).toBeLessThanOrEqual(140);
  });
});

describe("previewText", () => {
  it("joins hook and body, strips fact tags and appends new hashtags once", () => {
    expect(previewText({ hook: "Hook", body: "Shipped it [F1]. #postgres", hashtags: ["postgres", "backend"] })).toBe("Hook\n\nShipped it. #postgres\n\n#backend");
  });
});

describe("claimRanges", () => {
  const body = "The new  async I/O lets Postgres issue requests concurrently [F2].\nUp to 3x faster reads from storage, for scans.";
  it("finds claims ignoring case, spacing, fact tags and trailing punctuation", () => {
    const { ranges, missing } = claimRanges(body, [
      { id: "a", claim_text: "The new async I/O lets Postgres issue requests concurrently.", verdict: "supported" },
      { id: "b", claim_text: "up to 3x faster reads from storage.", verdict: "supported" },
    ]);
    expect(missing).toEqual([]);
    expect(body.slice(ranges[0].start, ranges[0].end)).toBe("The new  async I/O lets Postgres issue requests concurrently");
    expect(body.slice(ranges[1].start, ranges[1].end)).toBe("Up to 3x faster reads from storage");
  });
  it("reports claims that were edited away", () => {
    const { ranges, missing } = claimRanges("Totally different text now.", [{ id: "a", claim_text: "Up to 3x faster reads from storage.", verdict: "supported" }]);
    expect(ranges).toEqual([]);
    expect(missing).toEqual(["a"]);
  });
});

describe("gateSteps", () => {
  const ready = { status: "ready", factcheck_status: "pass", profile_check: "aligned" };
  it("unlocks approval exactly when canApprove does", () => {
    const combos = [
      ready,
      { ...ready, factcheck_status: "warn" },
      { ...ready, factcheck_status: "fail" },
      { ...ready, profile_check: "off_tone" },
      { ...ready, profile_check: null },
      { ...ready, status: "drafted" },
    ];
    for (const d of combos) {
      for (const hp of [true, false]) {
        const steps = gateSteps(d, hp);
        expect(steps.map((s) => s.key)).toEqual(["profile", "facts", "approve"]);
        expect(steps[2].state === "current").toBe(canApprove(d, hp).ok);
      }
    }
  });
  it("marks blocked steps", () => {
    const s = gateSteps({ ...ready, factcheck_status: "fail", profile_check: "off_topic" }, true);
    expect(s[0].state).toBe("blocked");
    expect(s[1].state).toBe("blocked");
    expect(s[2].state).toBe("todo");
    expect(gateSteps(ready, false)[0].detail).toMatch(/Import/);
  });
  it("shows done for approved posts", () => {
    expect(gateSteps({ ...ready, status: "scheduled" }, true)[2]).toMatchObject({ state: "done", detail: "Approved and scheduled" });
    expect(gateSteps(ready, true, { supported: 3, total: 3 })[1].detail).toBe("3 of 3 factual claims supported");
  });
});

describe("checkQuickEdit", () => {
  it("accepts rewrites that keep facts", () => {
    expect(checkQuickEdit("Up to 3x faster [F2]. Nice.", "3x faster reads [F2].").ok).toBe(true);
  });
  it("rejects new numbers or new citations", () => {
    expect(checkQuickEdit("Up to 3x faster.", "Up to 5x faster.")).toMatchObject({ ok: false });
    expect(checkQuickEdit("Fast [F1].", "Fast [F1]. Also [F4].")).toMatchObject({ ok: false });
    expect(checkQuickEdit("x", "  ")).toMatchObject({ ok: false });
  });
});
