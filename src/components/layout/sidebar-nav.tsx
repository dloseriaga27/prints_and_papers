import Link from "next/link";
import { Printer } from "lucide-react";

import { getCurrentUser } from "@/lib/auth/dal";
import { NAVIGATION } from "@/config/navigation";
import { cn } from "@/lib/utils";

/**
 * Server component: reads the current user's permissions to decide which links
 * to render. This is presentation only — every destination re-checks its own
 * permission server-side.
 */
export async function SidebarNav() {
  const user = await getCurrentUser();
  const permissions = user?.permissions ?? new Set();

  const sections = NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => permissions.has(item.permission)),
  })).filter((section) => section.items.length > 0);

  return (
    <nav className="flex h-full flex-col gap-6 p-4" aria-label="Main">
      <Link href="/dashboard" className="flex items-center gap-2 px-2">
        <span
          className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground"
          aria-hidden="true"
        >
          <Printer className="size-4" />
        </span>
        <span className="font-semibold">Prints and Papers</span>
      </Link>

      <div className="flex flex-col gap-5 overflow-y-auto">
        {sections.map((section) => (
          <div key={section.label ?? "root"} className="flex flex-col gap-1">
            {section.label ? (
              <h2 className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {section.label}
              </h2>
            ) : null}

            {section.items.map((item) => {
              const className = cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                item.ready
                  ? "hover:bg-accent hover:text-accent-foreground"
                  : "cursor-not-allowed text-muted-foreground/60",
              );

              if (!item.ready) {
                return (
                  <span
                    key={item.href}
                    className={className}
                    aria-disabled="true"
                    title="Not implemented yet"
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden="true" />
                    {item.label}
                    <span className="ml-auto text-[10px] uppercase">Soon</span>
                  </span>
                );
              }

              return (
                <Link key={item.href} href={item.href} className={className}>
                  <item.icon className="size-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

export function SidebarNavFallback() {
  return (
    <div className="flex h-full flex-col gap-6 p-4" aria-hidden="true">
      <div className="flex items-center gap-2 px-2">
        <span className="size-8 animate-pulse rounded-md bg-muted" />
        <span className="h-4 w-32 animate-pulse rounded bg-muted" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 8 }, (_, index) => (
          <span key={index} className="h-8 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    </div>
  );
}
