"use client";

import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Next 16.3 stabilised the `retry` prop. Prefer it over `reset`: `retry()`
 * re-fetches and re-renders the boundary's children inside a transition,
 * whereas `reset()` only clears error state without refetching.
 */
export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Alert variant="destructive">
        <AlertCircle aria-hidden="true" />
        <AlertTitle>Something went wrong</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>
            {error.name === "ForbiddenError"
              ? "You do not have permission to view this page."
              : "This page could not be loaded."}
          </p>
          {error.digest ? (
            <p className="font-mono text-xs">Reference: {error.digest}</p>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => retry()}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}
