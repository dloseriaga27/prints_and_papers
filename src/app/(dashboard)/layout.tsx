import { Suspense } from "react";

import {
  HeaderActions,
  HeaderActionsFallback,
} from "@/components/layout/header-actions";
import { MobileNav } from "@/components/layout/mobile-nav";
import {
  SidebarNav,
  SidebarNavFallback,
} from "@/components/layout/sidebar-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { TopSearch } from "@/components/layout/top-search";
import { UserMenu, UserMenuFallback } from "@/components/layout/user-menu";

/**
 * Dashboard shell.
 *
 * The sidebar is a full-height white rail and the content sits on a tinted
 * canvas, so the two read as separate planes without needing a divider. The
 * header is transparent and rides on that canvas rather than being its own
 * banded strip — that is what keeps the page feeling like one surface.
 *
 * Deliberately performs NO authentication check and NO top-level `await`:
 *
 *  - Layouts do not re-render on navigation and cannot stop nested segments
 *    from rendering, so a check here would not be a real control. Each page and
 *    Server Action calls the Data Access Layer itself.
 *  - Awaiting the session here would hold `{children}` behind that query. The
 *    session-reading parts sit in their own Suspense boundaries instead, which
 *    is also what Cache Components requires.
 */
export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-svh flex-1 bg-background">
      <aside className="hidden w-72 shrink-0 bg-sidebar md:block">
        <div className="sticky top-0 h-svh">
          <Suspense fallback={<SidebarNavFallback />}>
            <SidebarNav />
          </Suspense>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-3 px-4 pt-5 pb-1 md:px-8 md:pt-7">
          <MobileNav>
            <Suspense fallback={<SidebarNavFallback />}>
              <SidebarNav />
            </Suspense>
          </MobileNav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <TopSearch />
            <ThemeToggle />

            <Suspense fallback={<HeaderActionsFallback />}>
              <HeaderActions />
            </Suspense>

            <span
              className="hidden h-7 w-px bg-border sm:block"
              aria-hidden="true"
            />

            <Suspense fallback={<UserMenuFallback />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>

        <main className="flex-1 px-4 pt-4 pb-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
