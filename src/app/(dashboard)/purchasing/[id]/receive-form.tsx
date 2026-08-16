"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { receiveOrderAction, type PurchasingFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: PurchasingFormState = {};

export type ReceivableLine = {
  itemId: string;
  materialName: string;
  sku: string;
  unitLabel: string;
  ordered: string;
  received: string;
  outstanding: string;
};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Receiving...
        </>
      ) : (
        "Receive stock"
      )}
    </Button>
  );
}

/**
 * Books a delivery in.
 *
 * Each box is **what arrived now**, not a running total — entering 10 twice
 * receives 20, which is what a second partial delivery means. Boxes are
 * prefilled with what is still outstanding, because a full delivery is the
 * common case; the server refuses anything above it.
 *
 * It keeps rendering with no lines once everything has arrived. That is not
 * decoration: the component stays mounted across the revalidation, so the
 * confirmation of the receipt that *completed* the order is still on screen
 * instead of vanishing with the last input.
 */
export function ReceiveForm({
  orderId,
  lines,
}: {
  orderId: string;
  lines: ReceivableLine[];
}) {
  const action = receiveOrderAction.bind(null, orderId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);

  if (lines.length === 0) {
    return (
      <div className="space-y-4">
        {state.success ? (
          <Alert role="status">
            <CheckCircle2 aria-hidden="true" />
            <AlertDescription>{state.success}</AlertDescription>
          </Alert>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Everything on this order has been received. Stock is on the
          materials&rsquo; ledgers; a mistaken receipt is corrected by reversing
          the movement it created, not by editing this order.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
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

      <div className="space-y-3">
        {lines.map((line, index) => (
          <div
            key={line.itemId}
            className="flex flex-wrap items-end justify-between gap-3 rounded-card border p-3"
          >
            <input
              type="hidden"
              name={`items[${index}].itemId`}
              value={line.itemId}
            />

            <div className="min-w-40 flex-1">
              <p className="text-sm font-medium">{line.materialName}</p>
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">{line.sku}</span> · {line.ordered}{" "}
                ordered, {line.received} received
              </p>
            </div>

            <div className="w-40 space-y-1.5">
              <Label htmlFor={`receive-${line.itemId}`} className="text-xs">
                Arriving now ({line.unitLabel})
              </Label>
              <Input
                id={`receive-${line.itemId}`}
                name={`items[${index}].quantity`}
                inputMode="decimal"
                defaultValue={line.outstanding}
              />
            </div>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        Each box is what arrived in this delivery, not the running total.
        Receiving writes a stock movement per line — to undo one, reverse that
        movement on the material.
      </p>

      <SubmitButton />
    </form>
  );
}
