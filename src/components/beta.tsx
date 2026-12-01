import { Check, Gauge } from "lucide-react";
import { BETA_PLAN, betaCaps } from "@/lib/plans";

/** What's included in the free beta, plus the per-person fair-use caps. Server component. */
export function BetaIncluded({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "grid gap-4 sm:grid-cols-2" : "grid gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Everything included</p>
        <ul className="mt-2 space-y-2 text-sm text-ink-2">
          {BETA_PLAN.features.map((f) => (
            <li key={f} className="flex gap-2">
              <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-proof" strokeWidth={3} />
              <span>{f}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-line bg-paper p-4">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
          <Gauge aria-hidden className="h-3.5 w-3.5" /> Fair-use caps, per person
        </p>
        <dl className="mt-2 divide-y divide-line text-sm">
          {betaCaps().map((c) => (
            <div key={c.label} className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-ink-2">{c.label}</dt>
              <dd className="font-semibold tabular-nums text-ink">{c.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-muted">Caps reset automatically each day, week or month. They keep AI and web-research costs fair for everyone.</p>
      </div>
    </div>
  );
}
