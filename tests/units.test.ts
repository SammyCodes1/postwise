import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { classifyCommentHeuristic, labelNeedsCaution } from "@/lib/copilot";
import { decryptSecret, encryptSecret, safeEqual } from "@/lib/crypto";
import { dueCheckpoints } from "@/lib/linkedin/cm-analytics";
import { buildAuthorizeUrl, buildPostBody, createPost, LinkedInApiError } from "@/lib/linkedin/api";
import { buildCommentary, buildPlainText, escapeLittleText, parseCommentUrn } from "@/lib/linkedin/text";
import { mapPaystackEvent, verifyPaystackSignature } from "@/lib/paystack";
import { checkLimit, PLANS } from "@/lib/plans";
import { computeWeeklyMetrics, latestSnapshot, streakWeeks } from "@/lib/reports";
import { decideAfterPublish, reconnectReminderDue } from "@/lib/safety";
import { suggestSlots } from "@/lib/schedule";
import { localDayBounds, wallClockToUtc, weekStart } from "@/lib/time";
import { findBannedWords, heuristicStyleCard } from "@/lib/voice";

const usage0 = { draftsThisWeek: 0, sources: 0, copilotThisMonth: 0, llmCallsThisWeek: 0, publishedToday: 0 };

describe("crypto", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  it("round-trips tokens with AES-256-GCM and random IVs", () => {
    const a = encryptSecret("secret-token", key);
    const b = encryptSecret("secret-token", key);
    expect(a).not.toBe(b);
    expect(a).not.toContain("secret-token");
    expect(decryptSecret(a, key)).toBe("secret-token");
  });
  it("rejects tampering and wrong keys", () => {
    const c = encryptSecret("x", key);
    // Flip a ciphertext byte (editing the last base64 char can land on padding bits and change nothing).
    const [v, data] = c.split(".");
    const buf = Buffer.from(data, "base64");
    buf[buf.length - 1] ^= 0xff;
    const tampered = `${v}.${buf.toString("base64")}`;
    expect(() => decryptSecret(tampered, key)).toThrow();
    expect(() => decryptSecret(c, Buffer.alloc(32, 8).toString("base64"))).toThrow();
    expect(() => encryptSecret("x", "short")).toThrow(/32 bytes/);
  });
  it("compares secrets in constant time", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("plan limits", () => {
  it("free plan is copy-paste only", () => {
    expect(checkLimit("free", "api_publish", usage0)).toMatchObject({ ok: false, upgrade: true });
  });
  it("enforces the 3 drafts/week free limit", () => {
    expect(checkLimit("free", "draft", { ...usage0, draftsThisWeek: 2 }).ok).toBe(true);
    expect(checkLimit("free", "draft", { ...usage0, draftsThisWeek: 3 }).ok).toBe(false);
    expect(checkLimit("creator", "draft", { ...usage0, draftsThisWeek: 300 }).ok).toBe(true);
  });
  it("daily cap = min(user cap, plan max)", () => {
    expect(checkLimit("creator", "api_publish", { ...usage0, publishedToday: 1 }, 3).ok).toBe(false);
    expect(checkLimit("pro", "api_publish", { ...usage0, publishedToday: 1 }, 3).ok).toBe(true);
    expect(checkLimit("pro", "api_publish", { ...usage0, publishedToday: 1 }, 1).ok).toBe(false);
    expect(checkLimit("pro", "api_publish", { ...usage0, publishedToday: 3 }, 3)).toMatchObject({ ok: false, upgrade: false });
  });
  it("caps sources, co-pilot and LLM calls", () => {
    expect(checkLimit("free", "source", { ...usage0, sources: 1 }).ok).toBe(false);
    expect(checkLimit("creator", "copilot", { ...usage0, copilotThisMonth: 30 }).ok).toBe(false);
    expect(checkLimit("pro", "copilot", { ...usage0, copilotThisMonth: 9999 }).ok).toBe(true);
    expect(checkLimit("free", "llm", { ...usage0, llmCallsThisWeek: PLANS.free.llmCallsPerWeek! }).ok).toBe(false);
  });
  it("unknown plans fall back to free", () => {
    expect(checkLimit("hacker", "api_publish", usage0).ok).toBe(false);
  });
});

describe("safety kill switch", () => {
  it("401 revokes and pauses", () => {
    expect(decideAfterPublish({ ok: false, status: 401, message: "" }, 0)).toMatchObject({ pauseUser: true, connectionStatus: "revoked", eventType: "api_401" });
  });
  it("403 pauses", () => {
    expect(decideAfterPublish({ ok: false, status: 403, message: "" }, 0)).toMatchObject({ pauseUser: true, eventType: "api_403" });
  });
  it("429 backs off without pausing", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    const d = decideAfterPublish({ ok: false, status: 429, message: "" }, 0, now);
    expect(d).toMatchObject({ pauseUser: false, draftStatus: "scheduled", action: "backoff" });
    expect(d.retryAt!.getTime()).toBe(now.getTime() + 30 * 60_000);
  });
  it("pauses after two consecutive failures", () => {
    expect(decideAfterPublish({ ok: false, status: 500, message: "" }, 0).pauseUser).toBe(false);
    expect(decideAfterPublish({ ok: false, status: 500, message: "" }, 1).pauseUser).toBe(true);
  });
  it("success resets", () => {
    expect(decideAfterPublish({ ok: true }, 1)).toMatchObject({ draftStatus: "published", pauseUser: false });
  });
  it("reconnect reminders at ~day 50 and ~day 57", () => {
    const connected = new Date("2026-10-01T00:00:00Z");
    const conn = { connected_at: connected.toISOString(), token_expires_at: new Date(connected.getTime() + 60 * 86_400_000).toISOString(), reminder_50_sent_at: null, reminder_57_sent_at: null };
    const day = (n: number) => new Date(connected.getTime() + n * 86_400_000);
    expect(reconnectReminderDue(conn, day(40))).toBeNull();
    expect(reconnectReminderDue(conn, day(50))).toBe("day50");
    expect(reconnectReminderDue({ ...conn, reminder_50_sent_at: "x" }, day(52))).toBeNull();
    expect(reconnectReminderDue({ ...conn, reminder_50_sent_at: "x" }, day(57))).toBe("day57");
    expect(reconnectReminderDue(conn, day(61))).toBe("expired");
  });
});

describe("LinkedIn helpers", () => {
  it("escapes little-text reserved characters", () => {
    expect(escapeLittleText("a (b) [c] @d *e* _f_ ~g~ <h> {i} | \\")).toBe("a \\(b\\) \\[c\\] \\@d \\*e\\* \\_f\\_ \\~g\\~ \\<h\\> \\{i\\} \\| \\\\");
  });
  it("turns hashtags into hashtag templates and strips fact tags", () => {
    const c = buildCommentary({ hook: "Shipped (finally)!", body: "Built it in 2025 [F1]. #buildinpublic", hashtags: ["NextJS", "buildinpublic"] });
    expect(c).toContain("Shipped \\(finally\\)!");
    expect(c).not.toContain("[F1]");
    expect(c).toContain("{hashtag|\\#|buildinpublic}");
    expect(c).toContain("{hashtag|\\#|NextJS}");
    expect(c.match(/buildinpublic/g)).toHaveLength(1);
  });
  it("builds plain text for copy-paste", () => {
    expect(buildPlainText({ hook: "Hi", body: "There [F2]", hashtags: ["a"] })).toBe("Hi\n\nThere\n\n#a");
  });
  it("builds the authorize URL with minimal scopes", () => {
    const u = new URL(buildAuthorizeUrl({ clientId: "cid", redirectUri: "https://app/cb", state: "st" }));
    expect(u.origin + u.pathname).toBe("https://www.linkedin.com/oauth/v2/authorization");
    expect(u.searchParams.get("scope")).toBe("openid profile w_member_social");
    expect(u.searchParams.get("state")).toBe("st");
  });
  it("builds Posts API bodies for text, image and article", () => {
    const base = { authorUrn: "urn:li:person:1", commentary: "hi" };
    expect(buildPostBody(base)).toMatchObject({ author: "urn:li:person:1", visibility: "PUBLIC", lifecycleState: "PUBLISHED" });
    expect(buildPostBody({ ...base, imageUrn: "urn:li:image:9" }).content).toEqual({ media: { id: "urn:li:image:9" } });
    expect(buildPostBody({ ...base, article: { url: "https://x.dev" } }).content).toEqual({ article: { source: "https://x.dev", title: "https://x.dev" } });
  });
  it("createPost returns the URN and surfaces API status codes", async () => {
    const ok = (async () => new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:42" } })) as unknown as typeof fetch;
    await expect(createPost({ accessToken: "t", authorUrn: "u", commentary: "c" }, ok)).resolves.toEqual({ urn: "urn:li:share:42", status: 201 });
    const denied = (async () => new Response(JSON.stringify({ message: "nope" }), { status: 403 })) as unknown as typeof fetch;
    await expect(createPost({ accessToken: "t", authorUrn: "u", commentary: "c" }, denied)).rejects.toBeInstanceOf(LinkedInApiError);
  });
  it("parses comment URNs from links when present", () => {
    expect(parseCommentUrn("https://www.linkedin.com/feed/update/urn:li:activity:1?commentUrn=urn%3Ali%3Acomment%3A%28activity%3A1%2C2%29")).toBe("urn:li:comment:(activity:1,2)");
    expect(parseCommentUrn("https://www.linkedin.com/feed/update/urn:li:activity:1")).toBeNull();
    expect(parseCommentUrn("https://evil.com/?commentUrn=x")).toBeNull();
  });
  it("CM checkpoints come due at +1h, +3h, +24h", () => {
    const t0 = new Date("2026-11-30T08:00:00Z");
    const at = (h: number) => new Date(t0.getTime() + h * 3_600_000);
    expect(dueCheckpoints(t0, [], at(0.5))).toHaveLength(0);
    expect(dueCheckpoints(t0, [], at(2)).map((c) => c.checkpoint)).toEqual(["1h"]);
    expect(dueCheckpoints(t0, ["1h"], at(25)).map((c) => c.checkpoint)).toEqual(["3h", "24h"]);
  });
});

describe("Paystack", () => {
  const secret = "sk_test_dummy";
  it("verifies HMAC-SHA512 signatures", () => {
    const body = JSON.stringify({ event: "charge.success" });
    const sig = createHmac("sha512", secret).update(body).digest("hex");
    expect(verifyPaystackSignature(body, sig, secret)).toBe(true);
    expect(verifyPaystackSignature(body + " ", sig, secret)).toBe(false);
    expect(verifyPaystackSignature(body, null, secret)).toBe(false);
  });
  it("maps subscription events to plans", () => {
    const codes = { creator: "PLN_c", pro: "PLN_p" };
    const create = mapPaystackEvent({ event: "subscription.create", data: { plan: { plan_code: "PLN_p" }, subscription_code: "SUB_1", customer: { email: "a@b.c" } } }, codes);
    expect(create).toMatchObject({ plan: "pro", status: "active", providerRef: "SUB_1", grantsPlan: true });
    const disable = mapPaystackEvent({ event: "subscription.disable", data: { plan: { plan_code: "PLN_c" }, subscription_code: "SUB_2" } }, codes);
    expect(disable).toMatchObject({ plan: "creator", status: "cancelled", grantsPlan: false });
    expect(mapPaystackEvent({ event: "transfer.success", data: {} }, codes)).toBeNull();
    expect(mapPaystackEvent({ event: "charge.success", data: { metadata: { user_id: "u1", plan: "creator" }, reference: "r" } }, codes)).toMatchObject({ userId: "u1", plan: "creator" });
  });
});

describe("time & scheduling", () => {
  it("converts wall-clock time in Lagos (UTC+1) to UTC", () => {
    expect(wallClockToUtc("2026-12-01T08:30", "Africa/Lagos").toISOString()).toBe("2026-12-01T07:30:00.000Z");
  });
  it("computes local day bounds for the daily cap", () => {
    const { start, end } = localDayBounds(new Date("2026-11-30T23:30:00Z"), "Africa/Lagos");
    expect(start.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-01T23:00:00.000Z");
  });
  it("finds the Monday week start", () => {
    expect(weekStart(new Date("2026-12-03T12:00:00Z"), "Africa/Lagos")).toBe("2026-11-30");
  });
  it("suggests slots from the user's own stats, falling back to starter slots", () => {
    expect(suggestSlots([], "Africa/Lagos").map((s) => s.hour)).toEqual([8, 12, 17]);
    const perf = [
      { publishedAt: new Date("2026-11-02T18:00:00Z"), impressions: 900 },
      { publishedAt: new Date("2026-11-03T18:10:00Z"), impressions: 1100 },
      { publishedAt: new Date("2026-11-04T07:00:00Z"), impressions: 200 },
      { publishedAt: new Date("2026-11-05T07:00:00Z"), impressions: 300 },
    ];
    const s = suggestSlots(perf, "Africa/Lagos");
    expect(s[0]).toMatchObject({ hour: 19 });
    expect(s[0].reason).toMatch(/1,000/);
  });
});

describe("reports", () => {
  it("computes totals, leaderboards and streaks", () => {
    const m = computeWeeklyMetrics(
      "2026-11-30",
      [
        { publicationId: "1", publishedAt: new Date(), hook: "A", pillar: "Career", format: "Story", impressions: 1000, reactions: 40, comments: 8, reshares: 2 },
        { publicationId: "2", publishedAt: new Date(), hook: "B", pillar: "Tech", format: "How-to", impressions: 500, reactions: 10, comments: 0, reshares: 0 },
      ],
      ["2026-11-30", "2026-11-23", "2026-11-09"],
    );
    expect(m).toMatchObject({ posts: 2, impressions: 1500, streakWeeks: 2, bestPost: { hook: "A", impressions: 1000 } });
    expect(m.engagementRate).toBeCloseTo(60 / 1500, 4);
    expect(m.formatLeaderboard[0].name).toBe("Story");
  });
  it("prefers the latest checkpoint", () => {
    expect(latestSnapshot([{ checkpoint: "1h" }, { checkpoint: "24h" }, { checkpoint: "3h" }])?.checkpoint).toBe("24h");
    expect(streakWeeks([], "2026-11-30")).toBe(0);
  });
});

describe("co-pilot classifier", () => {
  it("labels comments", () => {
    expect(classifyCommentHeuristic("Great point about caching, thanks for sharing")).toBe("genuine");
    expect(classifyCommentHeuristic("How did you handle retries?")).toBe("question");
    expect(classifyCommentHeuristic("DM me for free crypto signals https://x.y")).toBe("spam");
    expect(classifyCommentHeuristic("This is garbage, you clown")).toBe("hostile");
    expect(classifyCommentHeuristic("We're hiring! Let's hop on a call about an open role")).toBe("offer");
  });
  it("flags hostile, offer and spam", () => {
    expect(labelNeedsCaution("hostile")).toBe(true);
    expect(labelNeedsCaution("offer")).toBe(true);
    expect(labelNeedsCaution("question")).toBe(false);
  });
});

describe("voice", () => {
  it("builds a heuristic style card", () => {
    const card = heuristicStyleCard([
      "I shipped a thing today.\nIt broke.\nI fixed it.\nHere's what I learned 🚀 #buildinpublic",
      "I think tests are underrated.\nWrite one today.\nYour future self will thank you.\nThoughts? #testing",
      "My biggest lesson this year?\nShip small.\nShip often.\nListen to users.",
    ]);
    expect(card.pov).toBe("first-person");
    expect(card.usesLineBreaks).toBe(true);
    expect(card.hashtagsPerPost).toBeCloseTo(0.7, 1);
    expect(card.summary.length).toBeGreaterThan(20);
  });
  it("finds banned words on word boundaries", () => {
    expect(findBannedWords("This is a total game-changer for synergy", ["synergy", "game-changer", "leverage"])).toEqual(["synergy", "game-changer"]);
    expect(findBannedWords("synergistic", ["synergy"])).toEqual([]);
  });
});
