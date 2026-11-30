import { redirect, unstable_rethrow } from "next/navigation";

/** Run a server action body, then redirect back with ?ok= or ?error= */
export async function runAndRedirect(path: string, fn: () => Promise<string | void>): Promise<never> {
  let ok = true;
  let msg = "Saved.";
  try {
    msg = (await fn()) || "Saved.";
  } catch (e) {
    unstable_rethrow(e); // let redirect()/notFound() through
    ok = false;
    msg = e instanceof Error ? e.message : "Something went wrong.";
  }
  const [base, hash] = path.split("#");
  const sep = base.includes("?") ? "&" : "?";
  redirect(`${base}${sep}${ok ? "ok" : "error"}=${encodeURIComponent(msg.slice(0, 300))}${hash ? `#${hash}` : ""}`);
}

export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

/** Run fn; on error redirect back to path with ?error=, otherwise return its value. */
export async function attempt<T>(path: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    const msg = e instanceof Error ? e.message : "Something went wrong.";
    const [base, hash] = path.split("#");
    redirect(`${base}${base.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg.slice(0, 300))}${hash ? `#${hash}` : ""}`);
  }
}
