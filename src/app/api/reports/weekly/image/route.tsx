import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import type { WeeklyMetrics } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";

// Weekly report PNG rendered with next/og (Satori). Data: the user's own logged stats.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  if (!supabase) return new Response("Not configured", { status: 503 });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const week = req.nextUrl.searchParams.get("week") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return new Response("Bad week", { status: 400 });
  const { data } = await supabase.from("weekly_reports").select("metrics").eq("user_id", user.id).eq("week_start", week).maybeSingle();
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).single();
  const m = (data?.metrics ?? null) as WeeklyMetrics | null;
  if (!m) return new Response("No report", { status: 404 });

  const stat = (label: string, value: string) => (
    <div style={{ display: "flex", flexDirection: "column", padding: 24, borderRadius: 16, background: "#eef2ff", flex: 1 }}>
      <div style={{ fontSize: 22, color: "#4f46e5" }}>{label}</div>
      <div style={{ fontSize: 48, fontWeight: 700, color: "#0f172a" }}>{value}</div>
    </div>
  );

  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "white", padding: 56, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 28, color: "#64748b" }}>Weekly LinkedIn report · week of {m.weekStart}</div>
            <div style={{ fontSize: 44, fontWeight: 700, color: "#0f172a" }}>{profile?.display_name ?? "My week"}</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#4f46e5", fontWeight: 700 }}>Postwise</div>
        </div>
        <div style={{ display: "flex", gap: 20, marginTop: 36 }}>
          {stat("Posts", String(m.posts))}
          {stat("Impressions", m.impressions.toLocaleString())}
          {stat("Engagement", `${(m.engagementRate * 100).toFixed(1)}%`)}
          {stat("Streak", `${m.streakWeeks}w`)}
        </div>
        <div style={{ display: "flex", gap: 32, marginTop: 36, flex: 1 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: "#0f172a" }}>Best post</div>
            <div style={{ fontSize: 24, color: "#334155", marginTop: 8 }}>{m.bestPost ? `“${m.bestPost.hook.slice(0, 110)}” · ${m.bestPost.impressions.toLocaleString()} impressions` : "Log stats to see your best post"}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: "#0f172a" }}>Format leaderboard</div>
            {m.formatLeaderboard.slice(0, 3).map((x, i) => (
              <div key={x.name} style={{ fontSize: 24, color: "#334155", marginTop: 8 }}>
                {i + 1}. {x.name}: {x.avgImpressions.toLocaleString()} avg
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ fontSize: 26, fontWeight: 700, color: "#0f172a" }}>Pillar leaderboard</div>
            {m.pillarLeaderboard.slice(0, 3).map((x, i) => (
              <div key={x.name} style={{ fontSize: 24, color: "#334155", marginTop: 8 }}>
                {i + 1}. {x.name}: {x.avgImpressions.toLocaleString()} avg
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 18, color: "#94a3b8" }}>From stats logged by the author. Not LinkedIn data.</div>
      </div>
    ),
    { width: 1200, height: 675 },
  );
  if (req.nextUrl.searchParams.get("download") === "1") {
    img.headers.set("Content-Disposition", `attachment; filename="postwise-week-${week}.png"`);
  }
  return img;
}
