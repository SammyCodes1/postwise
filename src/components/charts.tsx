// Hand-drawn SVG charts (no chart library). Each has an aria-label summary for screen readers.
import { cx } from "./ui";

export function Sparkline({ values, tone = "accent", className, label }: { values: number[]; tone?: "accent" | "proof"; className?: string; label: string }) {
  const w = 84;
  const h = 28;
  if (values.length < 2 || values.every((v) => v === 0)) return <svg className={cx("h-7 w-[84px]", className)} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}: not enough data`} />;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / (max - min || 1)) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const color = tone === "proof" ? "var(--proof-strong)" : "var(--accent)";
  return (
    <svg className={cx("h-7 w-[84px] overflow-visible", className)} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label}: ${values.join(", ")}`}>
      <path d={`${d} L${w} ${h} L0 ${h} Z`} fill={color} opacity={0.1} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.5} fill={color} />
    </svg>
  );
}

/** Vertical bars with labels underneath. */
export function BarChart({ points, label, format = (n) => n.toLocaleString(), height = 160 }: { points: { label: string; value: number; note?: string }[]; label: string; format?: (n: number) => string; height?: number }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <figure>
      <div className="flex items-end gap-2" style={{ height }} role="img" aria-label={`${label}: ${points.map((p) => `${p.label} ${format(p.value)}`).join("; ")}`}>
        {points.map((p, i) => (
          <div key={p.label + i} className="group flex h-full flex-1 flex-col justify-end">
            <span className="mb-1 text-center text-[10.5px] font-semibold tabular-nums text-muted opacity-0 transition group-hover:opacity-100">{format(p.value)}</span>
            <div
              className={cx("origin-bottom rounded-t-md transition-[height] duration-700 [animation:rise_.6s_ease-out_both]", i === points.length - 1 ? "bg-accent" : "bg-heat-2/70 group-hover:bg-heat-2")}
              style={{ height: `${Math.max(2, (p.value / max) * 100)}%`, animationDelay: `${i * 40}ms` }}
              title={`${p.label}: ${format(p.value)}${p.note ? ` (${p.note})` : ""}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2" aria-hidden>
        {points.map((p, i) => (
          <span key={p.label + i} className="flex-1 truncate text-center text-[10.5px] text-muted">
            {p.label}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Horizontal bars, e.g. pillars. */
export function HBars({ rows, label }: { rows: { name: string; value: number | null; sub?: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className="space-y-2.5" aria-label={label}>
      {rows.map((r) => (
        <li key={r.name}>
          <div className="mb-1 flex justify-between gap-2 text-xs">
            <span className="truncate font-semibold text-ink">{r.name}</span>
            <span className="shrink-0 tabular-nums text-muted">{r.value === null ? "no stats logged" : `${r.value.toLocaleString()} avg`}{r.sub ? ` · ${r.sub}` : ""}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${((r.value ?? 0) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 28-day posting heatmap (oldest first), 2 rows of 14. */
export function DayHeat({ days, label }: { days: { day: string; count: number }[]; label: string }) {
  const level = (n: number) => (n === 0 ? "bg-line" : n === 1 ? "bg-heat-1" : n === 2 ? "bg-heat-2" : "bg-accent");
  return (
    <div className="grid grid-cols-14 gap-[5px]" role="img" aria-label={`${label}: ${days.filter((d) => d.count).length} of ${days.length} days with a post`} style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
      {days.map((d, i) => (
        <span key={d.day} title={`${d.day}: ${d.count} post${d.count === 1 ? "" : "s"}`} className={cx("aspect-square rounded-[4px] [animation:pop_.3s_ease-out_both]", level(d.count))} style={{ animationDelay: `${i * 12}ms` }} />
      ))}
    </div>
  );
}

/** Weekday x time-of-day grid of average impressions. */
export function SlotHeat({ grid, cols, label }: { grid: (number | null)[][]; cols: string[]; label: string }) {
  const max = Math.max(1, ...grid.flat().map((v) => v ?? 0));
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <table className="w-full border-separate border-spacing-1 text-[11px]" aria-label={label}>
      <thead>
        <tr>
          <th className="w-10" />
          {cols.map((c) => (
            <th key={c} scope="col" className="pb-1 text-center font-semibold text-muted">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {grid.map((row, i) => (
          <tr key={days[i]}>
            <th scope="row" className="pr-1 text-left font-semibold text-muted">
              {days[i]}
            </th>
            {row.map((v, j) => {
              const t = v === null ? 0 : v / max;
              return (
                <td
                  key={j}
                  className="h-7 rounded-md text-center tabular-nums"
                  style={{ background: v === null ? "var(--paper-2)" : `color-mix(in srgb, var(--accent) ${Math.round(10 + t * 50)}%, var(--card))`, color: "var(--ink)" }}
                >
                  {v === null ? <span className="sr-only">no data</span> : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
