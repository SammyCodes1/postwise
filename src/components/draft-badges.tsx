import { Badge } from "./ui";
import type { Draft } from "@/lib/types";

export function DraftStatusBadge({ draft }: { draft: Pick<Draft, "status" | "factcheck_status"> }) {
  const map: Record<Draft["status"], { label: string; color: "gray" | "green" | "amber" | "red" | "blue" }> = {
    idea: { label: "Idea", color: "gray" },
    drafted: { label: "Drafted", color: "gray" },
    needs_proof: { label: draft.factcheck_status === "fail" ? "Blocked: contradiction" : "Needs proof", color: draft.factcheck_status === "fail" ? "red" : "amber" },
    ready: { label: draft.factcheck_status === "pass" ? "Ready to approve" : "Needs fact-check", color: draft.factcheck_status === "pass" ? "green" : "gray" },
    approved: { label: "Approved", color: "blue" },
    scheduled: { label: "Scheduled", color: "blue" },
    published: { label: "Published", color: "green" },
    rejected: { label: "Rejected", color: "gray" },
    failed: { label: "Failed", color: "red" },
  };
  const m = map[draft.status];
  return <Badge color={m.color}>{m.label}</Badge>;
}
