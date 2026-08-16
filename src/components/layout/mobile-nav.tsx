"use client";

import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Off-canvas sidebar for narrow screens.
 *
 * The sidebar itself is a server component, so it is passed in as children and
 * rendered into the drawer — this wrapper only owns the open/closed state.
 */
export function MobileNav({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  // A drawer that cannot be dismissed with Escape is a trap for keyboard users.
  useEffect(() => {
    if (!open) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className="md:hidden"
        onClick={() => {
          setOpen(true);
        }}
        aria-label="Open navigation"
        aria-expanded={open}
      >
        <Menu className="size-4" />
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-foreground/40"
            onClick={() => {
              setOpen(false);
            }}
            aria-label="Close navigation"
          />

          {/*
            Closing on a nav click rather than watching the pathname: the click
            is the actual intent, and reacting to the route afterwards means
            setting state from an effect for something already known here.
          */}
          <div
            className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r bg-sidebar shadow-xl"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a") !== null) {
                setOpen(false);
              }
            }}
          >
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute right-2 top-3 z-10"
              onClick={() => {
                setOpen(false);
              }}
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </Button>
            {children}
          </div>
        </div>
      ) : null}
    </>
  );
}
