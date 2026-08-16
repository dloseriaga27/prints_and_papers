"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Archive, RotateCcw } from "lucide-react";

import { setCustomerStatusAction, type CustomerFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

const INITIAL_STATE: CustomerFormState = {};

function ConfirmButton({
  label,
  icon,
}: {
  label: string;
  icon: React.ReactNode;
}) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="secondary" size="sm" disabled={pending}>
      {icon}
      {pending ? "Working..." : label}
    </Button>
  );
}

/**
 * Archive, deactivate and restore.
 *
 * Archiving is confirmed in two steps because it removes the customer from
 * every default list — destructive enough to be worth a deliberate second
 * click, though nothing is actually deleted.
 */
export function CustomerStatusActions({
  customerId,
  status,
}: {
  customerId: string;
  status: string;
}) {
  const [state, formAction] = useActionState(
    setCustomerStatusAction,
    INITIAL_STATE,
  );
  const [confirmingArchive, setConfirmingArchive] = useState(false);

  return (
    <div className="space-y-3 border-t pt-4">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      {status === "ARCHIVED" ? (
        <form action={formAction} className="space-y-2">
          <input type="hidden" name="id" value={customerId} />
          <input type="hidden" name="status" value="ACTIVE" />
          <p className="text-sm text-muted-foreground">
            This customer is archived and hidden from the default list. Their
            orders and invoices are untouched.
          </p>
          <ConfirmButton
            label="Restore customer"
            icon={<RotateCcw aria-hidden="true" />}
          />
        </form>
      ) : confirmingArchive ? (
        <form action={formAction} className="space-y-2">
          <input type="hidden" name="id" value={customerId} />
          <input type="hidden" name="status" value="ARCHIVED" />
          <p className="text-sm">
            Archive this customer? They will be hidden from the default list.
            Nothing is deleted, and you can restore them at any time.
          </p>
          <div className="flex gap-2">
            <ConfirmButton
              label="Yes, archive"
              icon={<Archive aria-hidden="true" />}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setConfirmingArchive(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setConfirmingArchive(true);
            }}
          >
            <Archive aria-hidden="true" />
            Archive
          </Button>

          <form action={formAction}>
            <input type="hidden" name="id" value={customerId} />
            <input
              type="hidden"
              name="status"
              value={status === "ACTIVE" ? "INACTIVE" : "ACTIVE"}
            />
            <ConfirmButton
              label={status === "ACTIVE" ? "Mark inactive" : "Mark active"}
              icon={<RotateCcw aria-hidden="true" />}
            />
          </form>
        </div>
      )}
    </div>
  );
}
