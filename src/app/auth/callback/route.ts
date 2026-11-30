import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/flash";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const errDesc = url.searchParams.get("error_description");
  if (errDesc) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(errDesc)}`, url.origin));

  const supabase = await createClient();
  if (!supabase || !code) return NextResponse.redirect(new URL("/login?error=Missing%20sign-in%20code", url.origin));

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error.message)}`, url.origin));
  return NextResponse.redirect(new URL(next, url.origin));
}
