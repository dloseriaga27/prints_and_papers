import Link from "next/link";
import { CalendarClock, FileWarning, Receipt } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { getComplianceSnapshot } from "@/lib/dashboard/queries";
import { cn } from "@/lib/utils";

/**
 * The header's icon cluster.
 *
 * The reference puts messages, alerts and a calendar here. Only two of those
 * have anything real to say today, so only those two are shown, and the dot
 * appears when there is genuinely something to see — a badge that is always lit
 * teaches people to ignore it.
 */
export async function HeaderActions() {
  const compliance = await getComplianceSnapshot();

  const deadlineSoon =
    compliance.deadline !== null && compliance.deadline.daysAway <= 14;

  return (
    <div className="hidden items-center gap-1 sm:flex">
      {compliance.invoiceNumberingBlocked ? (
        <Link
          href="/settings"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "relative text-muted-foreground hover:text-foreground",
          )}
          title="Invoice numbering is blocked — no Authority to Print range"
          aria-label="Invoice numbering is blocked"
        >
          <FileWarning className="size-4" aria-hidden="true" />
          {/* Magenta: this is an error state, which is the ink's only job. */}
          <span
            className="absolute top-1 right-1 size-2 rounded-full bg-destructive ring-2 ring-card"
            aria-hidden="true"
          />
        </Link>
      ) : compliance.supplementaryDocumentInUse ? (
        <Link
          href="/settings"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-sm" }),
            "relative text-muted-foreground hover:text-foreground",
          )}
          title="Customers are issued an Acknowledgement Receipt, not a BIR sales invoice"
          aria-label="Issuing acknowledgement receipts, not sales invoices"
        >
          <FileWarning className="size-4" aria-hidden="true" />
          {/* Yellow: awaiting registration, not a failure. */}
          <span
            className="absolute top-1 right-1 size-2 rounded-full bg-warning ring-2 ring-card"
            aria-hidden="true"
          />
        </Link>
      ) : null}

      <Link
        href="/settings"
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "relative text-muted-foreground hover:text-foreground",
        )}
        title={
          compliance.deadline === null
            ? "Filing deadlines"
            : `Next filing in ${compliance.deadline.daysAway} days`
        }
        aria-label="Filing deadlines"
      >
        <CalendarClock className="size-4" aria-hidden="true" />
        {deadlineSoon ? (
          <span
            className="absolute top-1 right-1 size-2 rounded-full bg-warning ring-2 ring-card"
            aria-hidden="true"
          />
        ) : null}
      </Link>

      <Link
        href="/settings"
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "text-muted-foreground hover:text-foreground",
        )}
        title="Tax settings"
        aria-label="Tax settings"
      >
        <Receipt className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

export function HeaderActionsFallback() {
  return (
    <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
      {Array.from({ length: 2 }, (_, index) => (
        <span key={index} className="size-7 animate-pulse rounded-md bg-muted" />
      ))}
    </div>
  );
}
