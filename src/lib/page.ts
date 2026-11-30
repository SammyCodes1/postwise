export function flash(sp: Record<string, string | string[] | undefined>) {
  return {
    ok: typeof sp.ok === "string" ? sp.ok : undefined,
    error: typeof sp.error === "string" ? sp.error : undefined,
  };
}
