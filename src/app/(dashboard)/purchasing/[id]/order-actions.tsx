"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Ban, Send } from "lucide-react";

import {
  cancelOrderAction,
  markOrderedAction,
  type PurchasingFormState,
} from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: PurchasingFormState = {};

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

/** Sends a draft to the supplier. After this, what was ordered is fixed. */
export function MarkOrderedButton({ orderId }: { orderId: string }) {
  const action = markOrderedAction.bind(null, orderId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);

  return (
    <form action={formAction} className="contents">
      <PendingButton>
        <Send aria-hidden="true" />
        Mark as ordered
      </PendingButton>
      {state.error ? (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}

/**
 * Cancels an order.
 *
 * A reason is required, and the dialog says plainly that stock already received
 * stays received — those movements record goods that physically arrived.
 */
export function CancelOrderButton({
  orderId,
  hasReceipts,
}: {
  orderId: string;
  hasReceipts: boolean;
}) {
  const action = cancelOrderAction.bind(null, orderId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [open, setOpen] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);

  // Derived, not stored: once the cancellation succeeds the dialog has nothing
  // left to ask, and the revalidated page removes the button entirely.
  const showDialog = open && state.success === undefined;

  useEffect(() => {
    if (!showDialog) {
      return;
    }

    reasonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showDialog]);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Ban aria-hidden="true" />
        Cancel order
      </Button>

      {showDialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
            className="w-full max-w-md rounded-card border bg-card p-6 text-left shadow-lg"
          >
            <h2 id="cancel-order-title" className="text-lg font-semibold">
              Cancel this purchase order?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasReceipts
                ? "Stock already received stays received — those movements record goods that actually arrived. Cancelling only stops the rest being expected."
                : "The order stays on record with the reason you give."}
            </p>

            <form action={formAction} className="mt-4 space-y-4" noValidate>
              {state.error ? (
                <Alert variant="destructive" role="alert">
                  <AlertCircle aria-hidden="true" />
                  <AlertDescription>{state.error}</AlertDescription>
                </Alert>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="cancel-reason">
                  Reason
                  <span className="text-destructive" aria-hidden="true"> *</span>
                </Label>
                <Input
                  ref={reasonRef}
                  id="cancel-reason"
                  name="reason"
                  required
                  placeholder="Supplier out of stock"
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  Keep order
                </Button>
                <PendingButton variant="destructive">
                  Cancel order
                </PendingButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
