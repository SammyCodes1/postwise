import { Check, Lock, X } from "lucide-react";
import type { GateStep } from "@/lib/editor";
import { cx } from "./ui";

function Dot({ step, n }: { step: GateStep; n: number }) {
  const base = "relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold";
  if (step.state === "done")
    return (
      <span className={cx(base, "animate-pop bg-proof-strong text-on-proof ring-4 ring-proof-soft")}>
        <svg viewBox="0 0 24 24" className="check-draw h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  if (step.state === "blocked")
    return (
      <span className={cx(base, "animate-pulse-ring bg-bad text-card ring-4 ring-bad-soft")}>
        <X aria-hidden className="h-4 w-4" strokeWidth={3} />
      </span>
    );
  if (step.state === "current") return <span className={cx(base, "bg-accent text-on-accent ring-4 ring-accent-soft")}>{n}</span>;
  return (
    <span className={cx(base, "bg-paper-2 text-muted ring-1 ring-line")}>
      {step.key === "approve" ? <Lock aria-hidden className="h-3.5 w-3.5" /> : n}
    </span>
  );
}

/** Profile fit -> Fact-check -> Your approval. Display only: the gate itself is enforced by canApprove, the DB trigger and publish.ts. */
export function GateStepper({ steps, className }: { steps: GateStep[]; className?: string }) {
  return (
    <ol aria-label="Approval steps" className={cx("flex flex-col gap-3 rounded-[14px] border border-line bg-card p-4 shadow-card sm:flex-row sm:items-center sm:gap-0", className)}>
      {steps.map((st, i) => (
        <li key={st.key} className="flex items-center sm:flex-1 sm:last:flex-none">
          <div className="flex items-center gap-3">
            <Dot step={st} n={i + 1} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">
                {st.label}
                <span className="sr-only">: {st.state === "done" ? "passed" : st.state === "blocked" ? "blocked" : st.state === "current" ? "in progress" : "waiting"}.</span>
              </p>
              <p className={cx("text-xs", st.state === "blocked" ? "text-bad" : "text-muted")}>{st.detail}</p>
            </div>
          </div>
          {i < steps.length - 1 && (
            <div className="mx-4 hidden h-[3px] flex-1 overflow-hidden rounded-full bg-line sm:block" aria-hidden>
              <div className={cx("h-full rounded-full bg-proof-strong transition-[width] duration-700", st.state === "done" ? "w-full" : "w-0")} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

export function GateDots({ steps }: { steps: GateStep[] }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={steps.map((s) => `${s.label}: ${s.state === "done" ? "passed" : s.state}`).join(", ")}>
      {steps.map((st, i) => (
        <span key={st.key} className="inline-flex items-center gap-1">
          <span
            className={cx(
              "grid h-[22px] w-[22px] place-items-center rounded-full text-[11px] font-bold",
              st.state === "done" ? "bg-proof-soft text-proof" : st.state === "blocked" ? "bg-bad-soft text-bad" : st.state === "current" ? "bg-accent-soft text-accent-ink" : "bg-paper-2 text-muted ring-1 ring-line",
            )}
            aria-hidden
          >
            {st.state === "done" ? <Check className="h-3 w-3" strokeWidth={3} /> : st.state === "blocked" ? "!" : i + 1}
          </span>
          {i < steps.length - 1 && <span className="h-0.5 w-2.5 rounded bg-line" aria-hidden />}
        </span>
      ))}
    </span>
  );
}
