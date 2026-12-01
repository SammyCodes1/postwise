"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "pw-theme";
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

/** Saves the choice and swaps the class on <html>. "system" removes it so the CSS media query decides. */
export function setTheme(t: ThemeChoice) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  try {
    if (t === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {}
  if (t !== "system") root.classList.add(t);
  listeners.forEach((l) => l());
}

export function cycleTheme() {
  const order: ThemeChoice[] = ["system", "light", "dark"];
  setTheme(order[(order.indexOf(read()) + 1) % order.length]);
}

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "system",
  );
}

const labels: Record<ThemeChoice, string> = { system: "System", light: "Light", dark: "Dark" };

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const t = useTheme();
  const Icon = t === "dark" ? Moon : t === "light" ? Sun : Monitor;
  return (
    <button
      type="button"
      onClick={cycleTheme}
      className="inline-flex items-center gap-2 rounded-[11px] border border-line bg-card px-3 py-2 text-sm font-medium text-ink-2 transition hover:border-line-strong hover:text-ink"
      aria-label={`Theme: ${labels[t]}. Click to change.`}
      title={`Theme: ${labels[t]}`}
    >
      <Icon aria-hidden className="h-4 w-4" />
      {!compact && <span>{labels[t]}</span>}
    </button>
  );
}

export function ThemeSelect() {
  const t = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex gap-1 rounded-xl border border-line bg-paper p-1">
      {(["system", "light", "dark"] as const).map((v) => {
        const Icon = v === "dark" ? Moon : v === "light" ? Sun : Monitor;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={t === v}
            onClick={() => setTheme(v)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${t === v ? "bg-card text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink"}`}
          >
            <Icon aria-hidden className="h-4 w-4" />
            {labels[v]}
          </button>
        );
      })}
    </div>
  );
}
