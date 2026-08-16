"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle, Undo2 } from "lucide-react";

import {
  recordPaymentAction,
  refundAction,
  type FinanceFormState,
} from "../../finance/actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: FinanceFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "GCASH", label: "GCash" },
  { value: "MAYA", label: "Maya" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
] as const;

/** Methods whose money lands elsewhere and must be reconcilable. */
const REFERENCE_REQUIRED = new Set([
  "GCASH",
  "MAYA",
  "BANK_TRANSFER",
  "CARD",
]);

function SubmitButton({ label, variant }: { label: string; variant?: "destructive" }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" size="sm" variant={variant} disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Recording...
        </>
      ) : (
        label
      )}
    </Button>
  );
}

/**
 * Takes a payment against an existing order, or gives money back.
 *
 * Both live here because they are the same conversation at the counter — "what
 * do they still owe" and "what do we owe them" — and both are checked against
 * the server's own figure, never against anything this form sends.
 */
export function PaymentForm({
  orderId,
  outstanding,
  netReceived,
  canRefund,
}: {
  orderId: string;
  /** What the customer still owes, as the server computed it. */
  outstanding: string;
  /** What the business is holding — the ceiling on a refund. */
  netReceived: string;
  canRefund: boolean;
}) {
  const [payState, payAction] = useActionState(
    recordPaymentAction.bind(null, orderId),
    INITIAL_STATE,
  );
  const [refundState, refundFormAction] = useActionState(
    refundAction.bind(null, orderId),
    INITIAL_STATE,
  );

  const [method, setMethod] = useState("CASH");
  const [refundMethod, setRefundMethod] = useState("CASH");
  const [showRefund, setShowRefund] = useState(false);

  const owes = Number.parseFloat(outstanding) > 0;
  const holding = Number.parseFloat(netReceived) > 0;

  return (
    <div className="space-y-4">
      {payState.error ?? refundState.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {payState.error ?? refundState.error}
          </AlertDescription>
        </Alert>
      ) : null}

      {payState.success ?? refundState.success ? (
        <Alert role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>
            {payState.success ?? refundState.success}
          </AlertDescription>
        </Alert>
      ) : null}

      {owes ? (
        <form action={payAction} className="space-y-3" noValidate>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="payment-method" className="text-xs">
                Method
              </Label>
              <select
                id="payment-method"
                name="method"
                className={selectClass}
                value={method}
                onChange={(event) => {
                  setMethod(event.target.value);
                }}
              >
                {METHODS.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="payment-amount" className="text-xs">
                Amount (₱)
              </Label>
              <Input
                id="payment-amount"
                name="amount"
                inputMode="decimal"
                defaultValue={outstanding}
                aria-invalid={payState.fieldErrors?.["amount"] ? true : undefined}
              />
              <p className="text-xs text-muted-foreground">
                ₱{outstanding} outstanding.
              </p>
              {payState.fieldErrors?.["amount"] ? (
                <p id="amount-error" className="text-xs text-destructive">
                  {payState.fieldErrors["amount"].join(" ")}
                </p>
              ) : null}
            </div>

            {REFERENCE_REQUIRED.has(method) ? (
              <div className="space-y-1.5">
                <Label htmlFor="payment-reference" className="text-xs">
                  Reference number
                </Label>
                <Input id="payment-reference" name="referenceNumber" />
              </div>
            ) : null}
          </div>

          <SubmitButton label="Record payment" />
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nothing outstanding on this order.
        </p>
      )}

      {canRefund && holding ? (
        <div className="border-t pt-4">
          {showRefund ? (
            <form action={refundFormAction} className="space-y-3" noValidate>
              {/*
                A refund is its own record, never a change to the payment it
                answers to — that is the only way the books can show money
                coming in and later going out.
              */}
              <p className="text-xs text-muted-foreground">
                Recorded as its own numbered refund. The original payment is
                left exactly as it was. Up to ₱{netReceived} can be given back.
              </p>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="refund-method" className="text-xs">
                    Method
                  </Label>
                  <select
                    id="refund-method"
                    name="method"
                    className={selectClass}
                    value={refundMethod}
                    onChange={(event) => {
                      setRefundMethod(event.target.value);
                    }}
                  >
                    {METHODS.map((entry) => (
                      <option key={entry.value} value={entry.value}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="refund-amount" className="text-xs">
                    Amount (₱)
                  </Label>
                  <Input
                    id="refund-amount"
                    name="amount"
                    inputMode="decimal"
                    defaultValue={netReceived}
                    aria-invalid={
                      refundState.fieldErrors?.["amount"] ? true : undefined
                    }
                  />
                </div>

                {REFERENCE_REQUIRED.has(refundMethod) ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="refund-reference" className="text-xs">
                      Reference number
                    </Label>
                    <Input id="refund-reference" name="referenceNumber" />
                  </div>
                ) : null}

                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="refund-reason" className="text-xs">
                    Reason
                    <span className="text-destructive" aria-hidden="true"> *</span>
                  </Label>
                  <Input
                    id="refund-reason"
                    name="reason"
                    required
                    placeholder="Job cancelled after payment"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <SubmitButton label="Issue refund" variant="destructive" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowRefund(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setShowRefund(true);
              }}
            >
              <Undo2 aria-hidden="true" />
              Refund
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
