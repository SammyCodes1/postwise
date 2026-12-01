// Pure calendar helpers (grid, daily cap, moving a post to another day). Shared by the
// calendar page, the drag-to-schedule board and the server action that saves a move.
import { toWallClockInput, tzOffsetMs, weekStart } from "./time";

export type CalItem = { id: string; when: string; hook: string; kind: "scheduled" | "published"; via?: string | null };

/** Local calendar day (YYYY-MM-DD) of an instant in `tz`. */
export function dayKey(iso: string | Date, tz: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Date(d.getTime() + tzOffsetMs(d, tz)).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Days to show: whole weeks from the Monday of `now`'s week (week view = 1-2 weeks, month view = 5-6 weeks covering the month). */
export function gridDays(now: Date, tz: string, view: "week" | "month"): string[] {
  if (view === "week") {
    const start = weekStart(now, tz);
    return Array.from({ length: 14 }, (_, i) => addDays(start, i));
  }
  const today = dayKey(now, tz);
  const first = `${today.slice(0, 8)}01`;
  const dow = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -dow);
  const month = today.slice(0, 7);
  const days: string[] = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    if (i % 7 === 0 && i >= 28 && d.slice(0, 7) !== month) break;
    days.push(d);
  }
  return days;
}

/** Same time of day, on another local day. Returns the "YYYY-MM-DDTHH:mm" wall-clock value. */
export function moveToDay(whenIso: string, targetDay: string, tz: string): string {
  const time = toWallClockInput(new Date(whenIso), tz).slice(11, 16);
  return `${targetDay}T${time}`;
}

/** Whether `targetDay` still has room under the daily cap (posts already scheduled or published by API that day, not counting `excludeId`). */
export function dayHasRoom(items: CalItem[], targetDay: string, tz: string, cap: number, excludeId?: string): { ok: boolean; used: number } {
  const used = items.filter((it) => it.id !== excludeId && (it.kind === "scheduled" || it.via === "api") && dayKey(it.when, tz) === targetDay).length;
  return { ok: used < cap, used };
}
