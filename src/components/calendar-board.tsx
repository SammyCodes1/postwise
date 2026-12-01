"use client";
import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, GripVertical } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { moveScheduledAction, undoMoveAction } from "@/app/dashboard/calendar/actions";
import { dayHasRoom, moveToDay, type CalItem } from "@/lib/calendar";
import { toast } from "./toast";
import { btn, cx } from "./ui";

type Props = {
  days: string[];
  items: CalItem[];
  approved: { id: string; hook: string }[];
  today: string;
  tz: string;
  cap: number;
  view: "week" | "month";
  preview: boolean;
  defaultHour: number;
};

const timeFmt = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const dayFmt = (day: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }).format(new Date(`${day}T12:00:00Z`));

function Chip({ it, tz, onMove }: { it: CalItem | { id: string; hook: string; kind: "approved"; when?: undefined }; tz: string; onMove: () => void }) {
  const draggable = it.kind !== "published";
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: it.id, disabled: !draggable, data: it });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cx(
        "group relative mt-1.5 rounded-lg border bg-card px-2 py-1.5 text-[11.5px] leading-snug shadow-[0_2px_6px_-3px_rgb(0_0_0/0.2)] transition-shadow",
        it.kind === "published" ? "border-line opacity-80" : "border-line hover:border-line-strong",
        isDragging && "z-20 rotate-[-2deg] border-accent shadow-pop",
      )}
    >
      <div className="flex items-start gap-1">
        {draggable && (
          <button type="button" {...listeners} {...attributes} aria-label={`Drag "${it.hook}" to another day`} className="-ml-0.5 mt-px cursor-grab touch-none rounded text-muted hover:text-ink active:cursor-grabbing">
            <GripVertical aria-hidden className="h-3.5 w-3.5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          {it.when && <span className="font-semibold text-ink">{timeFmt(it.when, tz)} · </span>}
          <Link href={`/dashboard/drafts/${it.id}`} className="text-ink-2 hover:text-ink hover:underline">
            {it.hook.length > 48 ? `${it.hook.slice(0, 46)}…` : it.hook}
          </Link>
          {it.kind === "published" && <span className="mt-0.5 block text-[10.5px] text-muted">{it.via === "manual" ? "posted by you" : "published"}</span>}
        </div>
      </div>
      {draggable && (
        <button type="button" onClick={onMove} className="mt-1 hidden text-[10.5px] font-semibold text-accent-ink hover:underline group-focus-within:block group-hover:block">
          Move…
        </button>
      )}
    </div>
  );
}

function Day({ day, children, today, past, full, label }: { day: string; children: React.ReactNode; today: boolean; past: boolean; full: boolean; label: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: day, disabled: past });
  return (
    <div
      ref={setNodeRef}
      aria-label={label}
      className={cx(
        "min-h-[112px] rounded-xl border p-2 transition",
        today ? "border-accent bg-accent-soft/60" : past ? "border-line/60 bg-paper-2/50" : "border-dashed border-line-strong bg-card/40",
        isOver && !past && (full ? "border-solid border-bad bg-bad-soft" : "border-solid border-proof-strong bg-proof-soft"),
      )}
    >
      {children}
    </div>
  );
}

export function CalendarBoard(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const items = p.items;
  const [ask, setAsk] = useState<{ id: string; hook: string; value: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor));

  function openAsk(id: string, hook: string, value: string) {
    setAsk({ id, hook, value });
    requestAnimationFrame(() => dialog.current?.showModal());
  }

  function onDragEnd(e: DragEndEvent) {
    const day = e.over?.id as string | undefined;
    if (!day) return;
    const it = e.active.data.current as CalItem | { id: string; hook: string; kind: "approved" };
    const value = "when" in it && it.when ? moveToDay(it.when, day, p.tz) : `${day}T${String(p.defaultHour).padStart(2, "0")}:00`;
    if (!dayHasRoom(items, day, p.tz, p.cap, it.id).ok) {
      toast(`That day is full (daily cap ${p.cap}).`, { kind: "error" });
      return;
    }
    openAsk(it.id, it.hook, value);
  }

  function confirm() {
    if (!ask) return;
    const a = ask;
    dialog.current?.close();
    if (p.preview) {
      toast("Preview mode: moves aren't saved. Configure Supabase to schedule for real.", { kind: "info" });
      return;
    }
    start(async () => {
      const r = await moveScheduledAction(a.id, a.value);
      if (!r.ok) {
        toast(r.message, { kind: "error", duration: 7000 });
        return;
      }
      const prev = r.previous;
      toast(r.message, {
        action: {
          label: "Undo",
          onClick: () =>
            start(async () => {
              const u = await undoMoveAction(a.id, prev);
              toast(u.message, { kind: u.ok ? "info" : "error" });
              router.refresh();
            }),
        },
        duration: 8000,
      });
      router.refresh();
    });
  }

  const byDay = new Map<string, CalItem[]>();
  for (const d of p.days) byDay.set(d, []);
  for (const it of items) {
    const k = dayOf(it.when, p.tz);
    if (byDay.has(k)) byDay.get(k)!.push(it);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.when.localeCompare(b.when));

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd} accessibility={{ screenReaderInstructions: { draggable: "Press space to pick up a post, use arrow keys to move it to another day, and space again to drop. You'll confirm the time before anything changes." } }}>
      {p.approved.length > 0 && (
        <div className="mb-4 rounded-[14px] border border-line bg-card p-4 shadow-card">
          <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
            <CalendarClock aria-hidden className="h-4 w-4 text-accent" /> Approved, not scheduled
          </p>
          <p className="mb-2 text-xs text-muted">Drag one onto a day, then confirm the time.</p>
          <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-4">
            {p.approved.map((a) => (
              <Chip key={a.id} it={{ ...a, kind: "approved" }} tz={p.tz} onMove={() => openAsk(a.id, a.hook, `${p.days.find((d) => d > p.today) ?? p.today}T${String(p.defaultHour).padStart(2, "0")}:00`)} />
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-7 gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted" aria-hidden>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="px-1">
            {d}
          </div>
        ))}
      </div>
      <div className={cx("mt-1.5 grid grid-cols-7 gap-2", pending && "opacity-70")}>
        {p.days.map((day) => {
          const list = byDay.get(day) ?? [];
          const past = day < p.today;
          const room = dayHasRoom(items, day, p.tz, p.cap);
          const otherMonth = p.view === "month" && day.slice(0, 7) !== p.today.slice(0, 7);
          return (
            <Day key={day} day={day} today={day === p.today} past={past} full={!room.ok} label={`${dayFmt(day, { weekday: "long", day: "numeric", month: "long" })}${past ? " (past)" : ""}, ${room.used} of ${p.cap} posts`}>
              <div className={cx("flex items-center justify-between text-[11px]", otherMonth ? "text-muted/60" : "text-muted")}>
                <span className={cx("font-semibold", day === p.today && "text-accent-ink")}>
                  {dayFmt(day, { day: "numeric" })}
                  {(day.endsWith("-01") || day === p.days[0]) && ` ${dayFmt(day, { month: "short" })}`}
                  {day === p.today && " · Today"}
                </span>
                {!past && (
                  <span className={cx("tabular-nums", !room.ok && "font-semibold text-accent-ink")} title="Posts that day / daily cap">
                    {room.used}/{p.cap}
                  </span>
                )}
              </div>
              {list.map((it) => (
                <Chip key={it.id + it.when} it={it} tz={p.tz} onMove={() => openAsk(it.id, it.hook, it.when ? moveToDay(it.when, day, p.tz) : `${day}T08:00`)} />
              ))}
            </Day>
          );
        })}
      </div>

      <dialog ref={dialog} className="m-auto w-[min(92vw,420px)] rounded-2xl border border-line bg-card p-0 text-ink shadow-pop backdrop:bg-black/40" onClose={() => setAsk(null)}>
        {ask && (
          <form
            method="dialog"
            className="space-y-4 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              confirm();
            }}
          >
            <div>
              <h2 className="font-display text-lg font-semibold">Confirm the new time</h2>
              <p className="mt-1 line-clamp-2 text-sm text-muted">&ldquo;{ask.hook}&rdquo;</p>
            </div>
            <label className="block space-y-1.5 text-sm font-semibold text-ink-2">
              Time ({p.tz})
              <input
                type="datetime-local"
                value={ask.value}
                onChange={(e) => setAsk({ ...ask, value: e.target.value })}
                required
                className="block w-full rounded-[11px] border border-line bg-paper px-3 py-2 text-sm font-normal text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </label>
            <p className="text-xs text-muted">The post stays exactly as you approved it. Only the time changes.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn.ghost} onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button type="submit" className={btn.primary}>
                Schedule
              </button>
            </div>
          </form>
        )}
      </dialog>
    </DndContext>
  );
}

function dayOf(iso: string, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return parts;
}
