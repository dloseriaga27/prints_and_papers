import Link from "next/link";
import { CalendarClock } from "lucide-react";

import { LogoMark } from "@/components/brand/logo";
import { NAVIGATION } from "@/config/navigation";
import { getCurrentUser } from "@/lib/auth/dal";
import { getComplianceSnapshot } from "@/lib/dashboard/queries";
import { formatDate } from "@/lib/tax/periods";
import { cn } from "@/lib/utils";

import { AutoHideScroll } from "./auto-hide-scroll";
import { NAV_ACCENTS } from "./nav-accents";
import { NavLink } from "./nav-link";

/**
 * Server component: reads the current user's permissions to decide which links
 * to render. This is presentation only — every destination re-checks its own
 * permission server-side.
 */
export async function SidebarNav() {
  const [user, compliance] = await Promise.all([
    getCurrentUser(),
    getComplianceSnapshot(),
  ]);

  const permissions = user?.permissions ?? new Set();

  const sections = NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => permissions.has(item.permission)),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-20 shrink-0 items-center px-6">
        <Link
          href="/dashboard"
          className="flex items-center gap-3 rounded-field outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <LogoMark className="size-10" />
          <span className="flex flex-col leading-none">
            <span className="text-[1.05rem] font-extrabold tracking-tight">
              PRINTS
            </span>
            <span className="text-[0.6rem] font-semibold tracking-[0.18em] text-muted-foreground">
              AND PAPERS
            </span>
          </span>
        </Link>
      </div>

      <AutoHideScroll className="flex-1 overflow-y-auto px-3 py-2">
        <nav className="flex flex-col gap-5" aria-label="Main">
          {sections.map((section) => (
            <div key={section.label ?? "root"} className="flex flex-col gap-1">
              {section.label ? (
                // Tinted with the group's own ink, so the heading and the tiles
                // below it read as one band rather than as a label sitting
                // above unrelated colour.
                <h2
                  className={cn(
                    "px-3 pb-1 text-[0.6rem] font-bold uppercase tracking-[0.14em]",
                    NAV_ACCENTS[section.accent].heading,
                  )}
                >
                  {section.label}
                </h2>
              ) : null}

              {section.items.map((item) => (
                <NavLink
                  key={item.href}
                  href={item.href}
                  label={item.label}
                  ready={item.ready}
                  accent={section.accent}
                >
                  <item.icon className="size-[1.05rem]" aria-hidden="true" />
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </AutoHideScroll>

      {/*
        The reference parks a promo card here. A business system has nothing to
        upsell, so the slot carries the one genuinely time-critical number the
        app can compute — how long until the next filing is due.
      */}
      {compliance.deadline === null ? null : (
        <div className="p-4">
          <Link
            href="/settings"
            className="relative block overflow-hidden rounded-card p-4 text-white shadow-accent outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(145deg, #0065B5 0%, #2195F2 100%)",
              }}
              aria-hidden="true"
            />
            <span className="relative flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-[0.68rem] font-medium text-white/75">
                <CalendarClock className="size-3.5" aria-hidden="true" />
                Next filing
              </span>
              <span className="text-xl font-bold tabular-nums">
                {compliance.deadline.daysAway} days
              </span>
              <span className="text-[0.68rem] text-white/70">
                2551Q due {formatDate(compliance.deadline.observed)}
              </span>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}

export function SidebarNavFallback() {
  return (
    <div className="flex h-full flex-col" aria-hidden="true">
      <div className="flex h-20 shrink-0 items-center gap-3 px-6">
        <span className="size-10 animate-pulse rounded-card bg-muted" />
        <span className="h-5 w-28 animate-pulse rounded bg-muted" />
      </div>
      <div className="flex flex-col gap-2 px-4">
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index} className="h-9 animate-pulse rounded-field bg-muted" />
        ))}
      </div>
    </div>
  );
}
