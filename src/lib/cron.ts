import "server-only";
import { configured, env } from "./env";
import { safeEqual } from "./crypto";

/** Verify "Authorization: Bearer <CRON_SECRET>" from Supabase pg_cron. */
export function cronAuthorized(req: Request): { ok: true } | { ok: false; status: number; message: string } {
  if (!configured.cron()) return { ok: false, status: 503, message: "CRON_SECRET not configured" };
  if (!configured.serviceRole()) return { ok: false, status: 503, message: "Service role not configured" };
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token || !safeEqual(token, env.cronSecret())) return { ok: false, status: 401, message: "Unauthorized" };
  return { ok: true };
}
