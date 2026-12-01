"use client";
import { Command } from "cmdk";
import { FileText, Monitor, Moon, PenLine, Search, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "./nav";
import { setTheme } from "./theme";

export type PaletteData = { drafts: { id: string; label: string; status: string }[]; sources: { id: string; label: string }[] };

const item = "flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-2 data-[selected=true]:bg-accent-soft data-[selected=true]:text-ink [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 [&>svg]:text-muted";
const group = "px-1 pt-2 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-muted";

export function CommandPalette({ data }: { data: PaletteData }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pw:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pw:palette", onOpen);
    };
  }, []);
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Command palette"
      overlayClassName="fixed inset-0 z-50 bg-black/40 animate-fade"
      contentClassName="fixed left-1/2 top-[14vh] z-50 w-[min(92vw,600px)] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-card text-ink shadow-pop animate-rise"
    >
      <div className="flex items-center gap-2 border-b border-line px-4">
        <Search aria-hidden className="h-4 w-4 text-muted" />
        <Command.Input placeholder="Search drafts, sources, or run a command…" className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted focus-visible:outline-none" />
        <kbd className="kbd">Esc</kbd>
      </div>
      <Command.List className="max-h-[60vh] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-muted">No matches.</Command.Empty>
        <Command.Group heading="Create" className={group}>
          <Command.Item className={item} onSelect={() => go("/dashboard/drafts#topic")} keywords={["research", "new", "topic"]}>
            <Sparkles aria-hidden /> Draft from a topic
          </Command.Item>
          <Command.Item className={item} onSelect={() => go("/dashboard/drafts#write")} keywords={["manual", "new"]}>
            <PenLine aria-hidden /> Write your own draft
          </Command.Item>
          <Command.Item className={item} onSelect={() => go("/dashboard/sources")} keywords={["proof", "github", "resume"]}>
            <ShieldCheck aria-hidden /> Add a source
          </Command.Item>
        </Command.Group>
        <Command.Group heading="Go to" className={group}>
          {NAV.map((n) => {
            const Icon = n.icon;
            return (
              <Command.Item key={n.href} className={item} onSelect={() => go(n.href)} value={`go ${n.label}`}>
                <Icon aria-hidden /> {n.label}
              </Command.Item>
            );
          })}
        </Command.Group>
        {data.drafts.length > 0 && (
          <Command.Group heading="Drafts" className={group}>
            {data.drafts.map((d) => (
              <Command.Item key={d.id} className={item} onSelect={() => go(`/dashboard/drafts/${d.id}`)} value={`draft ${d.label} ${d.id}`}>
                <FileText aria-hidden /> <span className="min-w-0 flex-1 truncate">{d.label}</span>
                <span className="text-[11px] text-muted">{d.status.replace("_", " ")}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {data.sources.length > 0 && (
          <Command.Group heading="Sources" className={group}>
            {data.sources.map((s) => (
              <Command.Item key={s.id} className={item} onSelect={() => go("/dashboard/sources")} value={`source ${s.label} ${s.id}`}>
                <ShieldCheck aria-hidden /> <span className="truncate">{s.label}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        <Command.Group heading="Theme" className={group}>
          {(
            [
              ["light", Sun, "Light theme"],
              ["dark", Moon, "Dark theme"],
              ["system", Monitor, "Match system theme"],
            ] as const
          ).map(([v, Icon, label]) => (
            <Command.Item
              key={v}
              className={item}
              value={label}
              onSelect={() => {
                setTheme(v);
                setOpen(false);
              }}
            >
              <Icon aria-hidden /> {label}
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}

/** The search-style button in the top bar that opens the palette. */
export function PaletteTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("pw:palette"))}
      className="flex w-full max-w-md items-center gap-2.5 rounded-[12px] border border-line bg-card px-3 py-2 text-left text-sm text-muted transition hover:border-line-strong"
    >
      <Search aria-hidden className="h-4 w-4" />
      <span className="flex-1 truncate">Search or run a command…</span>
      <kbd className="kbd hidden sm:inline">Ctrl K</kbd>
    </button>
  );
}
