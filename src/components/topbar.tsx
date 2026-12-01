"use client";
import { usePathname } from "next/navigation";
import { NAV, isActive } from "./nav";

/** Breadcrumb-style label for the current screen. The command palette trigger joins it in a later step. */
export function TopBarSlot() {
  const path = usePathname();
  const cur = [...NAV].reverse().find((n) => isActive(path, n.href));
  return <span className="text-sm font-semibold text-ink-2">{cur?.label ?? "Postwise"}</span>;
}
