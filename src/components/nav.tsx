"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/drafts", label: "Drafts" },
  { href: "/dashboard/calendar", label: "Calendar" },
  { href: "/dashboard/sources", label: "Sources" },
  { href: "/dashboard/voice", label: "Voice & pillars" },
  { href: "/dashboard/analytics", label: "Analytics" },
  { href: "/dashboard/copilot", label: "Co-pilot" },
  { href: "/dashboard/settings", label: "Settings" },
];

export function SideNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col">
      {NAV.map((n) => {
        const active = n.href === "/dashboard" ? path === n.href : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
