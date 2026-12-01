"use client";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export type ToastKind = "success" | "error" | "info";
export type ToastItem = { id: number; message: ReactNode; kind: ToastKind; action?: { label: string; onClick: () => void }; duration: number };

let items: ToastItem[] = [];
let nextId = 1;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function toast(message: ReactNode, opts: { kind?: ToastKind; action?: ToastItem["action"]; duration?: number } = {}) {
  const id = nextId++;
  items = [...items, { id, message, kind: opts.kind ?? "success", action: opts.action, duration: opts.duration ?? 5000 }].slice(-4);
  emit();
  return id;
}
export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function useToasts() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => items,
    () => items,
  );
}

function ToastView({ t }: { t: ToastItem }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || t.duration <= 0) return;
    const h = setTimeout(() => dismissToast(t.id), t.duration);
    return () => clearTimeout(h);
  }, [paused, t.id, t.duration]);
  const Icon = t.kind === "error" ? XCircle : t.kind === "info" ? Info : CheckCircle2;
  return (
    <div
      role={t.kind === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-sm animate-toast items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-paper shadow-pop"
    >
      <Icon aria-hidden className={`h-5 w-5 shrink-0 ${t.kind === "error" ? "text-[var(--bad-soft)]" : "text-[var(--proof-soft)]"}`} />
      <div className="min-w-0 flex-1">{t.message}</div>
      {t.action && (
        <button
          type="button"
          className="rounded-md px-2 py-1 font-semibold text-paper underline-offset-2 hover:underline"
          onClick={() => {
            t.action!.onClick();
            dismissToast(t.id);
          }}
        >
          {t.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="rounded-md p-1 opacity-70 hover:opacity-100" onClick={() => dismissToast(t.id)}>
        <X aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Toaster() {
  const list = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6">
      {list.map((t) => (
        <ToastView key={t.id} t={t} />
      ))}
    </div>
  );
}

/** Turns a server redirect's ?ok= message into a toast, then removes it from the URL. */
export function FlashToast({ ok }: { ok?: string }) {
  const shown = useRef<string | null>(null);
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    if (!ok || shown.current === ok) return;
    shown.current = ok;
    toast(ok, { kind: "success", duration: 6000 });
    const next = new URLSearchParams(params.toString());
    next.delete("ok");
    const qs = next.toString();
    router.replace(`${path}${qs ? `?${qs}` : ""}${window.location.hash}`, { scroll: false });
  }, [ok, params, path, router]);
  return null;
}

/**
 * A submit button whose action runs after a short undo window. Used for reject and delete:
 * the server action fires only if the user doesn't click Undo within `delayMs`.
 */
export function UndoSubmit({ children, className, message, delayMs = 5000, name, value }: { children: ReactNode; className: string; message: string; delayMs?: number; name?: string; value?: string }) {
  const armed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && timer.current) fire();
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  });
  function fire() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    armed.current = true;
    btnRef.current?.click();
  }
  return (
    <button
      ref={btnRef}
      type="submit"
      name={name}
      value={value}
      className={className}
      aria-disabled={waiting || undefined}
      onClick={(e) => {
        if (armed.current) {
          armed.current = false;
          setWaiting(false);
          return;
        }
        e.preventDefault();
        if (timer.current) return;
        setWaiting(true);
        timer.current = setTimeout(fire, delayMs);
        toast(message, {
          kind: "info",
          duration: delayMs,
          action: {
            label: "Undo",
            onClick: () => {
              if (timer.current) clearTimeout(timer.current);
              timer.current = null;
              setWaiting(false);
              toast("Undone. Nothing changed.", { kind: "info", duration: 2500 });
            },
          },
        });
      }}
    >
      {waiting ? "Undo available…" : children}
    </button>
  );
}
