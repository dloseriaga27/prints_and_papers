"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { NavAccent } from "@/config/navigation";
import { cn } from "@/lib/utils";

import { NAV_ACCENTS } from "./nav-accents";

/**
 * One sidebar entry.
 *
 * Client-side because the active state depends on the current path, which a
 * server component would not re-evaluate on navigation.
 *
 * Every item carries its section's process ink on a small tile — see
 * `nav-accents.ts` for which mix each one is — so the sidebar is scannable by
 * colour before it is read: the eye finds "the green group" long before it
 * finds the word "Purchasing". The active item fills that tile and tints its
 * row; inactive items keep the soft version, which is what makes the rail
 * colourful without turning it into a set of buttons someone left switched on.
 *
 * Marking the active item costs no extra width. An earlier version pinned a
 * marker to the rail's right edge with a negative offset, which the scroll
 * container clipped — `overflow-y: auto` forces `overflow-x` to `auto` too, so
 * anything hanging outside the box is cut off or drags in a scrollbar.
 */

export function NavLink({
  href,
  label,
  ready,
  accent,
  children,
}: {
  href: string;
  label: string;
  ready: boolean;
  accent: NavAccent;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // Match nested routes too, so /customers/123 keeps "Customers" lit — but
  // guard the boundary so /products never matches /products-archive.
  const active =
    ready && (pathname === href || pathname.startsWith(`${href}/`));

  const tone = NAV_ACCENTS[accent];

  if (!ready) {
    return (
      <span
        className="flex items-center gap-3 rounded-field px-3 py-2 text-[0.95rem] text-muted-foreground/50"
        aria-disabled="true"
        title="Not implemented yet"
      >
        {/* Colourless on purpose: an unbuilt destination should not look like
            a place you can go. */}
        <span className="flex size-8 shrink-0 items-center justify-center rounded-field bg-muted/60 text-muted-foreground/40">
          {children}
        </span>
        <span className="truncate">{label}</span>
        <span className="ml-auto text-[0.55rem] font-bold uppercase tracking-[0.1em]">
          Soon
        </span>
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-field px-3 py-2 text-[0.95rem] transition-colors",
        "outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        active
          ? cn("font-semibold", tone.row)
          : "font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-field transition-colors",
          active ? tone.active : tone.idle,
        )}
        aria-hidden="true"
      >
        {children}
      </span>

      <span className="truncate">{label}</span>
    </Link>
  );
}
