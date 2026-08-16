"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

/**
 * Light/dark switch.
 *
 * Deliberately a plain button rather than `role="switch"`. The server cannot
 * know the visitor's stored theme, so any state attribute — `aria-checked`,
 * `aria-pressed` — renders one value on the server and another on the client.
 * React does not patch mismatched attributes, so the control would announce the
 * wrong state for the life of the page. A button that names its *action*
 * instead of its state has no such attribute and cannot go stale.
 *
 * The visuals come from CSS keyed on the `.dark` class, which next-themes sets
 * before React hydrates — so both faces are always in the markup and the right
 * one shows without any JavaScript deciding.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <button
      type="button"
      aria-label="Toggle light and dark theme"
      title="Toggle theme"
      onClick={() => {
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
      }}
      className="flex h-10 items-center gap-1.5 rounded-full border bg-muted/60 px-2 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Sun
        className="size-4 text-ink-yellow dark:text-muted-foreground"
        aria-hidden="true"
      />

      <span
        className="relative h-4 w-8 rounded-full bg-primary/25 transition-colors"
        aria-hidden="true"
      >
        <span className="absolute top-0.5 left-0.5 size-3 rounded-full bg-primary shadow-sm transition-transform duration-200 dark:translate-x-4" />
      </span>

      <Moon
        className="size-4 text-muted-foreground dark:text-primary"
        aria-hidden="true"
      />
    </button>
  );
}
