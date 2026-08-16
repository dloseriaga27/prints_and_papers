"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Ban } from "lucide-react";

import { voidDocumentAction, type PosFormState } from "../../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: PosFormState = {};

function ConfirmButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="destructive" disabled={pending}>
      {pending ? "Voiding..." : "Void document"}
    </Button>
  );
}

/**
 * Voids a finalized document.
 *
 * Never a delete, and the dialog says why: the number was issued and stays
 * issued. A gap in the series is what an examiner asks about; a void with a
 * reason attached is what they expect to see.
 */
export function VoidDocumentButton({
  documentId,
  documentNumber,
}: {
  documentId: string;
  documentNumber: string;
}) {
  const action = voidDocumentAction.bind(null, documentId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [open, setOpen] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);

  // Derived, not stored: once it is voided the button is gone from the
  // revalidated page and the dialog has nothing left to ask.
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
        <Ban aria-hidden="true" />
        Void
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
            aria-labelledby="void-title"
            className="w-full max-w-md rounded-card border bg-card p-6 text-left shadow-lg"
          >
            <h2 id="void-title" className="text-lg font-semibold">
              Void {documentNumber}?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The document keeps its number and stays on record, marked as
              voided — a gap in the series is worse than a void in it. Every
              payment against it is voided too.
            </p>

            <form action={formAction} className="mt-4 space-y-4" noValidate>
              {state.error ? (
                <Alert variant="destructive" role="alert">
                  <AlertCircle aria-hidden="true" />
                  <AlertDescription>{state.error}</AlertDescription>
                </Alert>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="void-reason">
                  Reason
                  <span className="text-destructive" aria-hidden="true"> *</span>
                </Label>
                <Input
                  ref={reasonRef}
                  id="void-reason"
                  name="reason"
                  required
                  placeholder="Rung up against the wrong customer"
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
                  Keep it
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
