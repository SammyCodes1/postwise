import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Inbox } from "lucide-react";
import { FlashToast } from "./toast";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

const btnBase =
  "inline-flex items-center justify-center gap-2 rounded-[11px] px-4 py-2 text-sm font-semibold transition duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0";
export const btn = {
  primary: `${btnBase} bg-accent text-on-accent shadow-[0_6px_18px_-10px_var(--accent)] hover:bg-accent-hover`,
  secondary: `${btnBase} border border-line bg-card text-ink hover:border-line-strong hover:bg-paper-2`,
  danger: `${btnBase} bg-bad text-card hover:opacity-90`,
  ghost: `${btnBase} text-ink-2 hover:bg-paper-2 hover:text-ink`,
  ink: `${btnBase} bg-ink text-paper hover:opacity-90`,
  linkedin: `${btnBase} bg-[#0a66c2] text-white hover:bg-[#004182]`,
};

export function ButtonLink({ href, children, variant = "primary", className }: { href: string; children: ReactNode; variant?: keyof typeof btn; className?: string }) {
  return (
    <Link href={href} className={cx(btn[variant], className)}>
      {children}
    </Link>
  );
}

export const surface = "rounded-[14px] border border-line bg-card shadow-card";

export function Card({
  title,
  children,
  className,
  actions,
  description,
  icon,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
  icon?: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={cx(surface, "p-5", className)}>
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex min-w-0 gap-3">
            {icon && <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
            <div className="min-w-0">
              {title && <h2 className="font-display text-lg font-semibold leading-snug text-ink">{title}</h2>}
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const badgeColors = {
  gray: "bg-paper-2 text-ink-2 ring-1 ring-inset ring-line",
  green: "bg-proof-soft text-proof",
  amber: "bg-warn-soft text-warn",
  red: "bg-bad-soft text-bad",
  blue: "bg-info-soft text-info",
  accent: "bg-accent-soft text-accent-ink",
};
export type BadgeColor = keyof typeof badgeColors;

export function Badge({ children, color = "gray", className }: { children: ReactNode; color?: BadgeColor; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", badgeColors[color], className)}>{children}</span>;
}

export function Notice({ kind = "info", children }: { kind?: "info" | "success" | "warning" | "error"; children: ReactNode }) {
  const styles = {
    info: "border-info/25 bg-info-soft text-ink [&_a]:text-info",
    success: "border-proof/25 bg-proof-soft text-ink [&_a]:text-proof",
    warning: "border-warn/25 bg-warn-soft text-ink [&_a]:text-warn",
    error: "border-bad/25 bg-bad-soft text-ink [&_a]:text-bad",
  };
  return (
    <div role={kind === "error" ? "alert" : undefined} className={cx("animate-fade rounded-xl border px-4 py-3 text-sm", styles[kind])}>
      {children}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-ink-2">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const input =
  "block w-full rounded-[11px] border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted transition focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/25";

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex animate-rise flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="eyebrow mb-1 text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted">{eyebrow}</div>}
        <h1 className="font-display text-3xl font-semibold leading-tight text-ink">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-ink-2">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted", className)}>{children}</div>;
}

export function EmptyState({ title, children, icon, action }: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="animate-fade rounded-[14px] border border-dashed border-line-strong bg-card/50 px-6 py-10 text-center">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-ink [&>svg]:h-5 [&>svg]:w-5" aria-hidden>
        {icon ?? <Inbox />}
      </div>
      <p className="font-display text-base font-semibold text-ink">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Server-rendered flash from ?ok= / ?error= redirects; shown as a toast that auto-hides (see Toaster). */
export function FlashMessages({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  if (error) {
    return (
      <div className="mb-4">
        <Notice kind="error">{error}</Notice>
      </div>
    );
  }
  return (
    <Suspense fallback={null}>
      <FlashToast ok={ok} />
    </Suspense>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2.5 text-[17px] font-bold tracking-tight text-ink", className)}>
      <span className="relative grid h-[30px] w-[30px] place-items-center rounded-[9px] bg-ink font-display text-lg text-paper">
        P
        <span className="absolute -bottom-[3px] -right-[3px] h-[11px] w-[11px] rounded-full border-2 border-paper bg-proof-strong" aria-hidden />
      </span>
      Postwise
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden />;
}

export function Meter({ value, max, label, tone = "accent" }: { value: number; max: number | null; label?: ReactNode; tone?: "accent" | "proof" }) {
  const pct = max && max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      {label && <div className="mb-1 flex justify-between text-xs text-muted">{label}</div>}
      <div className="h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max ?? undefined}>
        <div className={cx("h-full rounded-full transition-[width] duration-500", pct >= 100 ? "bg-bad" : tone === "proof" ? "bg-proof-strong" : "bg-accent")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
