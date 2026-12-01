"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cx } from "./ui";

/** Suggested-time chips that fill the datetime input; the user still clicks Schedule. */
export function SlotPicker({ name, defaultValue, options, tz }: { name: string; defaultValue: string; options: { value: string; label: string; hint?: string }[]; tz: string }) {
  const [value, setValue] = useState(defaultValue);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Suggested times">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            title={o.hint}
            onClick={() => setValue(o.value)}
            aria-pressed={value === o.value}
            className={cx(
              "rounded-[10px] border px-3 py-1.5 text-sm font-semibold transition",
              value === o.value ? "border-accent bg-accent-soft text-accent-ink" : "border-line bg-card text-ink-2 hover:border-line-strong",
            )}
          >
            {o.label}
          </button>
        ))}
        <button type="button" onClick={() => ref.current?.showPicker?.()} className="rounded-[10px] border border-dashed border-line-strong px-3 py-1.5 text-sm font-semibold text-muted hover:text-ink">
          Custom…
        </button>
      </div>
      <label className="block text-xs text-muted">
        Time ({tz})
        <input ref={ref} type="datetime-local" name={name} value={value} onChange={(e) => setValue(e.target.value)} required className="mt-1 block w-full rounded-[11px] border border-line bg-paper px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25" />
      </label>
    </div>
  );
}

function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/** A = approve (only if the button is enabled), R = re-check, J/K = next/previous draft. */
export function DraftShortcuts({ prev, next }: { prev?: string | null; next?: string | null }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const k = e.key.toLowerCase();
      const click = (id: string) => {
        const b = document.getElementById(id) as HTMLButtonElement | null;
        if (b && !b.disabled) {
          e.preventDefault();
          b.click();
        }
      };
      if (k === "a") click("approve-btn");
      else if (k === "r") click("recheck-btn");
      else if (k === "j" && next) router.push(`/dashboard/drafts/${next}`);
      else if (k === "k" && prev) router.push(`/dashboard/drafts/${prev}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, router]);
  return null;
}
