import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { collectCmSnapshots } from "@/lib/services/cm";
import { publishDue } from "@/lib/services/publish";
import { createAdminClient } from "@/lib/supabase/admin";

// Called every minute by Supabase pg_cron. Publishes ONLY posts the user
// approved and scheduled for a time they chose (plan §5.7).
export async function POST(req: Request) {
  const auth = cronAuthorized(req);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  const admin = createAdminClient();
  const results = await publishDue(admin);
  const cm = await collectCmSnapshots(admin);
  return NextResponse.json({ processed: results.length, published: results.filter((r) => r.ok).length, cm });
}
