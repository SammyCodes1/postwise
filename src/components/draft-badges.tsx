import { Badge } from "./ui";
import type { Draft } from "@/lib/types";

export function DraftStatusBadge({ draft }: { draft: Pick<Draft, "status" | "factcheck_status"> & Partial<Pick<Draft, "profile_check">> }) {
  const readyLabel =
    draft.factcheck_status !== "pass"
      ? { label: "Needs fact-check", color: "gray" as const }
      : draft.profile_check === "aligned"
        ? { label: "Ready to approve", color: "green" as const }
        : draft.profile_check
          ? { label: draft.profile_check === "off_topic" ? "Off-topic" : "Off-tone", color: "amber" as const }
          : { label: "Needs profile check", color: "gray" as const };
  const map: Record<Draft["status"], { label: string; color: "gray" | "green" | "amber" | "red" | "blue" }> = {
    idea: { label: "Idea", color: "gray" },
    drafted: { label: "Drafted", color: "gray" },
    needs_proof: { label: draft.factcheck_status === "fail" ? "Blocked: contradiction" : "Needs proof", color: draft.factcheck_status === "fail" ? "red" : "amber" },
    ready: readyLabel,
    approved: { label: "Approved", color: "blue" },
    scheduled: { label: "Scheduled", color: "blue" },
    published: { label: "Published", color: "green" },
    rejected: { label: "Rejected", color: "gray" },
    failed: { label: "Failed", color: "red" },
  };
  const m = map[draft.status];
  return <Badge color={m.color}>{m.label}</Badge>;
}

export function FactCheckBadge({ status }: { status: Draft["factcheck_status"] }) {
  if (!status) return <Badge color="gray">Fact-check: not run</Badge>;
  return (
    <Badge color={status === "pass" ? "green" : status === "warn" ? "amber" : "red"}>
      Fact-check: {status === "pass" ? "all clear" : status === "warn" ? "needs proof" : "blocked"}
    </Badge>
  );
}

const profileLabel = { aligned: "Profile: aligned", off_topic: "Profile: off-topic", off_tone: "Profile: off-tone" } as const;

export function ProfileCheckBadge({ check, reason, showReason = false }: { check: Draft["profile_check"]; reason?: string | null; showReason?: boolean }) {
  const badge = check ? (
    <Badge color={check === "aligned" ? "green" : "amber"}>{profileLabel[check]}</Badge>
  ) : (
    <Badge color="gray">Profile: not checked</Badge>
  );
  if (!showReason) return <span title={reason ?? undefined}>{badge}</span>;
  return (
    <span className="inline-flex flex-col gap-1">
      {badge}
      {reason && <span className="text-xs text-slate-600">{reason}</span>}
    </span>
  );
}
