import { NextResponse } from "next/server";
import { exportUserData } from "@/lib/services/account";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { configured } from "@/lib/env";

export async function GET() {
  const supabase = await createClient();
  if (!supabase || !configured.serviceRole()) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const data = await exportUserData(createAdminClient(), user.id);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="postwise-export-${new Date().toISOString().slice(0, 10)}.json"` },
  });
}
