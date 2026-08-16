"use client";

import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";

/**
 * Header search.
 *
 * Routes to the customer list rather than pretending to search everything: that
 * is the only module with a search index today, and a box that silently matches
 * nothing is worse than one with a stated scope. Widen it as modules land.
 */
export function TopSearch() {
  const router = useRouter();

  return (
    <form
      role="search"
      className="relative hidden max-w-md flex-1 sm:block"
      onSubmit={(event) => {
        event.preventDefault();

        const data = new FormData(event.currentTarget);
        const query = String(data.get("q") ?? "").trim();

        router.push(
          query === "" ? "/customers" : `/customers?q=${encodeURIComponent(query)}`,
        );
      }}
    >
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        name="q"
        type="search"
        placeholder="Search customers..."
        aria-label="Search customers"
        className="rounded-field bg-muted/60 pl-9"
      />
    </form>
  );
}
