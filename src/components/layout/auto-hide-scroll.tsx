"use client";

import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/**
 * A scroll container whose scrollbar appears while it is being scrolled.
 *
 * CSS can express "pointer is over this" and "something inside has focus", but
 * there is no `:scrolling` pseudo-class — so the scrolling state is set here as
 * a `data-scrolling` attribute and styled by `.scroll-subtle` in globals.css.
 *
 * The attribute is written straight to the DOM through a ref rather than held
 * in state: a scroll handler fires dozens of times a second, and re-rendering
 * the whole sidebar on each one to toggle a class would be wasteful.
 */
export function AutoHideScroll({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  // Clear the pending timeout on unmount, so it cannot fire against a detached
  // node after the drawer closes.
  useEffect(() => {
    return () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current);
      }
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cn("scroll-subtle", className)}
      onScroll={() => {
        const element = ref.current;

        if (element === null) {
          return;
        }

        element.dataset["scrolling"] = "true";

        if (timer.current !== undefined) {
          window.clearTimeout(timer.current);
        }

        // Long enough to survive the gaps between wheel ticks, short enough
        // that the bar does not linger once scrolling stops.
        timer.current = window.setTimeout(() => {
          element.dataset["scrolling"] = "false";
        }, 700);
      }}
      {...props}
    >
      {children}
    </div>
  );
}
