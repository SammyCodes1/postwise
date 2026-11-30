// Timezone helpers. Stored times are UTC; we show the user's timezone.

/** Offset (ms) of `tz` from UTC at instant `d`. */
export function tzOffsetMs(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Start and end (UTC instants) of the local calendar day containing `d` in `tz`. */
export function localDayBounds(d: Date, tz: string): { start: Date; end: Date } {
  const off = tzOffsetMs(d, tz);
  const local = new Date(d.getTime() + off);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const start = new Date(startLocal - off);
  const end = new Date(start.getTime() + 86_400_000);
  return { start, end };
}

/** Convert a "YYYY-MM-DDTHH:mm" wall-clock value in `tz` to a UTC Date. */
export function wallClockToUtc(value: string, tz: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) throw new Error("Invalid date/time");
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  const off1 = tzOffsetMs(new Date(guess), tz);
  const off2 = tzOffsetMs(new Date(guess - off1), tz);
  return new Date(guess - off2);
}

export function formatInTz(d: Date | string, tz: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    dateStyle: "medium",
    timeStyle: "short",
    ...opts,
  }).format(typeof d === "string" ? new Date(d) : d);
}

export function toWallClockInput(d: Date, tz: string): string {
  const local = new Date(d.getTime() + tzOffsetMs(d, tz));
  return local.toISOString().slice(0, 16);
}

/** Monday 00:00 of the week containing `d` (local to tz), as YYYY-MM-DD. */
export function weekStart(d: Date, tz: string): string {
  const local = new Date(d.getTime() + tzOffsetMs(d, tz));
  const dow = (local.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow));
  return monday.toISOString().slice(0, 10);
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Current time (ms). Server components call this instead of Date.now() directly. */
export function nowMs(): number {
  return Date.now();
}
