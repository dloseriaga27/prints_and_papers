"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, LoaderCircle, Undo2 } from "lucide-react";

import { reverseMovementAction, type InventoryFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: InventoryFormState = {};

function ConfirmButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="destructive" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Reversing...
        </>
      ) : (
        "Reverse movement"
      )}
    </Button>
  );
}

/**
 * Reverses a single ledger line.
 *
 * A reversal is a new movement in the opposite direction, not a delete: the
 * original line stays visible and the two net to zero. The reason is required
 * because a stock correction with no explanation is indistinguishable from a
 * mistake being covered up.
 */
export function ReverseButton({
  materialId,
  movementId,
}: {
  materialId: string;
  movementId: string;
}) {
  const action = reverseMovementAction.bind(null, materialId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [open, setOpen] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);

  // Derived, not stored: a reversal succeeded, so the dialog has nothing left
  // to ask. The row itself disappears once the revalidated page arrives.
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
        variant="ghost"
        size="sm"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Undo2 aria-hidden="true" />
        Reverse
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
            aria-labelledby="reverse-title"
            className="w-full max-w-md rounded-card border bg-card p-6 text-left shadow-lg"
          >
            <h2 id="reverse-title" className="text-lg font-semibold">
              Reverse this movement?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The original line stays in the ledger. A matching opposite entry is
              added so the two cancel out.
            </p>

            <form action={formAction} className="mt-4 space-y-4" noValidate>
              <input type="hidden" name="movementId" value={movementId} />

              {state.error ? (
                <Alert variant="destructive" role="alert">
                  <AlertCircle aria-hidden="true" />
                  <AlertDescription>{state.error}</AlertDescription>
                </Alert>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor={`reverse-reason-${movementId}`}>
                  Reason
                  <span className="text-destructive" aria-hidden="true">
                    {" "}
                    *
                  </span>
                </Label>
                <Input
                  ref={reasonRef}
                  id={`reverse-reason-${movementId}`}
                  name="reason"
                  required
                  placeholder="Wrong quantity keyed in"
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
                  Cancel
                </Button>
                <ConfirmButton />
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
