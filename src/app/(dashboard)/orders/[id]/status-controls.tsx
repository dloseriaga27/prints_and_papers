"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, PlayCircle } from "lucide-react";

import { changeStatusAction, type OrderFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: OrderFormState = {};

export type StatusOption = {
  status: string;
  label: string;
  /** Cancelling, holding and refunding all demand an explanation. */
  needsReason: boolean;
};

function PendingButton({
  children,
  variant,
}: {
  children: React.ReactNode;
  variant?: "default" | "secondary" | "ghost" | "destructive";
}) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" size="sm" variant={variant} disabled={pending}>
      {children}
    </Button>
  );
}

/**
 * The buttons that move an order through the shop.
 *
 * Only the transitions the status machine actually allows are offered — the
 * server re-checks every one, so this is convenience rather than control, but a
 * button that always fails is worse than no button.
 */
export function StatusControls({
  orderId,
  options,
  onHold,
}: {
  orderId: string;
  options: StatusOption[];
  onHold: boolean;
}) {
  // One state for every move — quick buttons, the reason dialog and resume all
  // submit the same action. Separate states would let an older answer shadow a
  // newer one, and this card only has room for the latest.
  //
  // Resume in particular must not hold its own state: the button disappears the
  // moment it succeeds, and a component that unmounts on success can never
  // report that success.
  const [state, formAction] = useActionState(
    changeStatusAction.bind(null, orderId),
    INITIAL_STATE,
  );
  const [pendingStatus, setPendingStatus] = useState<StatusOption | null>(null);
  const reasonRef = useRef<HTMLInputElement>(null);

  // Derived, not stored: the dialog closes when the change it asked for is the
  // one that landed. Comparing the status, rather than merely "did something
  // succeed", is what makes a second hold openable after the first.
  const showDialog =
    pendingStatus !== null && state.appliedStatus !== pendingStatus.status;

  useEffect(() => {
    if (!showDialog) {
      return;
    }

    reasonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPendingStatus(null);
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showDialog]);

  return (
    <div className="space-y-3">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      {state.success ? (
        <Alert role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{state.success}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {onHold ? (
          <form action={formAction} className="contents">
            <input type="hidden" name="intent" value="resume" />
            <PendingButton>
              <PlayCircle aria-hidden="true" />
              Resume
            </PendingButton>
          </form>
        ) : null}

        {options.map((option) =>
          option.needsReason ? (
            // A reason is required, so the change goes through a dialog rather
            // than a one-click button that would have nowhere to put it.
            <Button
              key={option.status}
              type="button"
              size="sm"
              variant={option.status === "CANCELLED" ? "ghost" : "secondary"}
              onClick={() => {
                setPendingStatus(option);
              }}
            >
              {option.label}
            </Button>
          ) : (
            <form key={option.status} action={formAction} className="contents">
              <input type="hidden" name="status" value={option.status} />
              <PendingButton
                variant={
                  option.status === "COMPLETED" ? "default" : "secondary"
                }
              >
                {option.label}
              </PendingButton>
            </form>
          ),
        )}

        {options.length === 0 && !onHold ? (
          <p className="text-sm text-muted-foreground">
            This order is finished. Nothing further can happen to it.
          </p>
        ) : null}
      </div>

      {showDialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setPendingStatus(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="status-dialog-title"
            className="w-full max-w-md rounded-card border bg-card p-6 text-left shadow-lg"
          >
            <h2 id="status-dialog-title" className="text-lg font-semibold">
              {pendingStatus.label}?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {pendingStatus.status === "CANCELLED"
                ? "The order stays on record with the reason you give. Cancelling is final — correcting it later means raising a new order."
                : "Recorded against the order so the history explains itself."}
            </p>

            <form action={formAction} className="mt-4 space-y-4" noValidate>
              <input
                type="hidden"
                name="status"
                value={pendingStatus.status}
              />

              <div className="space-y-2">
                <Label htmlFor="status-reason">
                  Reason
                  <span className="text-destructive" aria-hidden="true"> *</span>
                </Label>
                <Input
                  ref={reasonRef}
                  id="status-reason"
                  name="reason"
                  required
                  placeholder={
                    pendingStatus.status === "CANCELLED"
                      ? "Customer changed their mind"
                      : "Waiting on artwork from the customer"
                  }
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setPendingStatus(null);
                  }}
                >
                  Never mind
                </Button>
                <PendingButton
                  variant={
                    pendingStatus.status === "CANCELLED"
                      ? "destructive"
                      : "default"
                  }
                >
                  {pendingStatus.label}
                </PendingButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
