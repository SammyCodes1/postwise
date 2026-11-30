"use server";
import { generateJson } from "@/lib/ai/gemini";
import { OCR_SYSTEM } from "@/lib/ai/prompts";
import { configured } from "@/lib/env";
import { runAndRedirect, str } from "@/lib/flash";
import { buildWeeklyReport } from "@/lib/services/reports";
import { requireUser } from "@/lib/session";
import { assertWithinLimit, recordLlm } from "@/lib/usage";

const P = "/dashboard/analytics";
const FIELDS = ["impressions", "members_reached", "reactions", "comments", "reshares", "saves", "link_clicks"] as const;

function num(v: FormDataEntryValue | null): number | null {
  if (typeof v !== "string" || v.trim() === "") return null;
  const n = Number(v.replace(/[,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new Error("Numbers must be zero or more.");
  return Math.round(n);
}

export async function logStats(fd: FormData) {
  await runAndRedirect(P, async () => {
    const { supabase, user } = await requireUser();
    const checkpoint = str(fd, "checkpoint");
    if (!["1h", "3h", "24h", "7d"].includes(checkpoint)) throw new Error("Pick a checkpoint.");
    const row: Record<string, unknown> = { user_id: user.id, publication_id: str(fd, "publication_id"), checkpoint, source: fd.get("from_ocr") === "1" ? "ocr" : "user", captured_at: new Date().toISOString() };
    for (const k of FIELDS) row[k] = num(fd.get(k));
    const { error } = await supabase.from("stats_snapshots").upsert(row, { onConflict: "publication_id,checkpoint,source" });
    if (error) throw new Error(error.message);
    return `Logged ${checkpoint} stats. Thanks!`;
  });
}

export async function ocrStats(fd: FormData) {
  const pub = str(fd, "publication_id");
  await runAndRedirect(P, async () => {
    if (!configured.gemini()) throw new Error("Screenshot reading needs GEMINI_API_KEY. Type the numbers instead.");
    const { supabase, user, profile } = await requireUser();
    await assertWithinLimit(supabase, profile, "llm");
    const file = fd.get("screenshot");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a screenshot.");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error("Use a PNG/JPG/WebP under 5 MB.");
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const r = await generateJson<Record<string, number | null>>({ system: OCR_SYSTEM, prompt: "Extract the analytics numbers.", images: [{ mimeType: file.type, base64 }] });
    await recordLlm(supabase, user.id, "ocr");
    const checkpoint = str(fd, "checkpoint") || "24h";
    const row: Record<string, unknown> = { user_id: user.id, publication_id: pub, checkpoint, source: "ocr", captured_at: new Date().toISOString() };
    for (const k of FIELDS) {
      const v = r[k];
      row[k] = typeof v === "number" && v >= 0 ? Math.round(v) : null;
    }
    const { error } = await supabase.from("stats_snapshots").upsert(row, { onConflict: "publication_id,checkpoint,source" });
    if (error) throw new Error(error.message);
    const found = FIELDS.filter((k) => row[k] !== null).map((k) => `${k.replace("_", " ")} ${row[k]}`);
    return found.length ? `Read from screenshot: ${found.join(", ")}. Check them below and correct if needed.` : "Couldn't read any numbers. Please type them in.";
  });
}

export async function refreshReport() {
  await runAndRedirect(`${P}#report`, async () => {
    const { supabase, user, profile } = await requireUser();
    await buildWeeklyReport(supabase, user.id, profile.timezone);
    return "Weekly report updated.";
  });
}
