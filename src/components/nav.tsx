"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, FileText, LayoutDashboard, MessagesSquare, Mic, Settings, ShieldCheck } from "lucide-react";

export const NAV = [
  { href: "/dashboard", label: "Today", icon: LayoutDashboard },
  { href: "/dashboard/drafts", label: "Drafts", icon: FileText },
  { href: "/dashboard/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/dashboard/sources", label: "Proof & sources", icon: ShieldCheck },
  { href: "/dashboard/voice", label: "Voice & profile", icon: Mic },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dashboard/copilot", label: "Co-pilot", icon: MessagesSquare },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
] as const;

export function isActive(path: string, href: string) {
  return href === "/dashboard" ? path === href : path.startsWith(href);
}

export function SideNav({ reviewCount = 0 }: { reviewCount?: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto lg:flex-col">
      {NAV.map((n) => {
        const active = isActive(path, n.href);
        const Icon = n.icon;
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-2.5 whitespace-nowrap rounded-[10px] px-2.5 py-2 text-sm font-medium transition ${
              active ? "bg-card text-ink shadow-card ring-1 ring-line" : "text-ink-2 hover:bg-card/60 hover:text-ink"
            }`}
          >
            <Icon aria-hidden className={`h-[17px] w-[17px] transition ${active ? "text-accent" : "text-muted group-hover:text-ink-2"}`} strokeWidth={1.9} />
            {n.label}
            {n.href === "/dashboard/drafts" && reviewCount > 0 && (
              <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] font-semibold text-on-accent" aria-label={`${reviewCount} awaiting review`}>
                {reviewCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
