import { Suspense } from "react";

import {
  SidebarNav,
  SidebarNavFallback,
} from "@/components/layout/sidebar-nav";
import { UserMenu, UserMenuFallback } from "@/components/layout/user-menu";

/**
 * Dashboard shell.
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
    <div className="flex min-h-svh flex-1">
      <aside className="hidden w-64 shrink-0 border-r bg-muted/30 md:block">
        <Suspense fallback={<SidebarNavFallback />}>
          <SidebarNav />
        </Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-end gap-4 border-b px-4">
          <Suspense fallback={<UserMenuFallback />}>
            <UserMenu />
          </Suspense>
        </header>

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
