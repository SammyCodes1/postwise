"use client";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { cx } from "./ui";

export const RESEARCH_STAGES = ["Searching the web", "Reading the sources", "Drafting 2 variants in your voice", "Running the profile check and fact-check"] as const;

/** Shown inside the topic form while it's submitting. Stages advance on a timer (the server does them in this order). */
export function ResearchProgress() {
  const { pending } = useFormStatus();
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => setStage((s) => Math.min(s + 1, RESEARCH_STAGES.length - 1)), 7000);
    return () => {
      clearInterval(id);
      setStage(0);
    };
  }, [pending]);
  if (!pending) return null;
  return (
    <div role="status" aria-live="polite" className="mt-1 w-full basis-full animate-fade rounded-xl border border-line bg-paper p-4">
      <ol className="space-y-2">
        {RESEARCH_STAGES.map((label, i) => (
          <li key={label} className={cx("flex items-center gap-2.5 text-sm transition", i > stage ? "text-muted" : "text-ink")}>
            <span className={cx("grid h-5 w-5 place-items-center rounded-full", i < stage ? "bg-proof-soft text-proof" : i === stage ? "bg-accent-soft text-accent-ink" : "bg-paper-2 ring-1 ring-line")}>
              {i < stage ? <Check aria-hidden className="h-3 w-3" strokeWidth={3} /> : i === stage ? <Loader2 aria-hidden className="h-3 w-3 animate-spin" /> : null}
            </span>
            {label}
            {i === stage && <span className="sr-only">(in progress)</span>}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted">Usually 20–60 seconds. Only findings with a source link are kept.</p>
    </div>
  );
}
