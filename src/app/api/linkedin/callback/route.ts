import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { configured, env } from "@/lib/env";
import { exchangeCode, getUserInfo, SHARE_SCOPES } from "@/lib/linkedin/api";
import { saveConnection } from "@/lib/services/linkedin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// OAuth callback for the separate publishing connection (w_member_social).
export async function GET(req: NextRequest) {
  const back = (kind: "ok" | "error", msg: string) => NextResponse.redirect(new URL(`/dashboard/settings?${kind}=${encodeURIComponent(msg)}#linkedin`, env.appUrl()));
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back("error", sp.get("error_description") || "LinkedIn connection was cancelled.");
  if (!configured.linkedin() || !configured.serviceRole()) return back("error", "LinkedIn isn't configured on this server.");

  const jar = await cookies();
  const expected = jar.get("li_oauth_state")?.value ?? "";
  jar.delete("li_oauth_state");
  const state = sp.get("state") ?? "";
  if (!expected || !state || !safeEqual(expected, state)) return back("error", "Security check failed (state mismatch). Please try again.");

  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) return NextResponse.redirect(new URL("/login", env.appUrl()));

  try {
    const token = await exchangeCode({ code: sp.get("code") ?? "", redirectUri: `${env.appUrl()}/api/linkedin/callback`, clientId: env.linkedinClientId(), clientSecret: env.linkedinClientSecret() });
    const info = await getUserInfo(token.access_token);
    const scopes = token.scope ? token.scope.split(/[ ,]+/).filter(Boolean) : SHARE_SCOPES;
    if (!scopes.includes("w_member_social")) return back("error", "Posting permission (w_member_social) wasn't granted. Add 'Share on LinkedIn' to the LinkedIn app.");
    await saveConnection(createAdminClient(), { userId: user.id, personUrn: `urn:li:person:${info.sub}`, accessToken: token.access_token, expiresIn: token.expires_in, scopes });
    return back("ok", "LinkedIn connected. You can now publish approved posts with one tap.");
  } catch (e) {
    return back("error", e instanceof Error ? e.message : "LinkedIn connection failed.");
  }
}
