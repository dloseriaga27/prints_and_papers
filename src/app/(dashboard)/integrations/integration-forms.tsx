"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2 } from "lucide-react";

import {
  ignoreExternalOrderAction,
  importOrderAction,
  retryImportAction,
  saveAccountAction,
  type IntegrationFormState,
} from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: IntegrationFormState = {};

const textareaClass =
  "flex w-full rounded-field border border-input bg-transparent px-3 py-2 font-mono text-xs shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function SubmitButton({
  label,
  variant,
  size,
}: {
  label: string;
  variant?: "default" | "secondary" | "ghost";
  size?: "sm";
}) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant={variant} size={size} disabled={pending}>
      {pending ? "Working..." : label}
    </Button>
  );
}

function Feedback({ state }: { state: IntegrationFormState }) {
  return (
    <>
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
    </>
  );
}

/**
 * A channel's connection settings.
 *
 * The stored secret is never rendered back — not masked, not present. A form
 * that round-trips a secret through the browser has put it somewhere it did not
 * need to be, and leaving the field blank keeps the stored one.
 */
export function AccountForm({
  channel,
  label,
  shopReference,
  isEnabled,
  hasSecret,
}: {
  channel: string;
  label: string;
  shopReference: string;
  isEnabled: boolean;
  hasSecret: boolean;
}) {
  const [state, formAction] = useActionState(saveAccountAction, INITIAL_STATE);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="channel" value={channel} />

      <Feedback state={state} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${channel}-shop`}>Shop reference</Label>
          <Input
            id={`${channel}-shop`}
            name="shopReference"
            defaultValue={shopReference}
            placeholder={`${label} shop id`}
          />
          <p className="text-xs text-muted-foreground">
            Optional. The marketplace&rsquo;s own identifier for this shop.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${channel}-secret`}>Webhook secret</Label>
          <Input
            id={`${channel}-secret`}
            name="webhookSecret"
            type="password"
            autoComplete="off"
            placeholder={hasSecret ? "Stored — leave blank to keep" : "Not set"}
            aria-invalid={state.fieldErrors?.["webhookSecret"] ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            Every payload is verified against this with HMAC-SHA256. It is never
            shown again once saved.
          </p>
          {state.fieldErrors?.["webhookSecret"] ? (
            <p
              id={`${channel}-secret-error`}
              className="text-xs text-destructive"
            >
              {state.fieldErrors["webhookSecret"].join(" ")}
            </p>
          ) : null}
        </div>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="isEnabled"
          defaultChecked={isEnabled}
          className="mt-0.5 size-4"
        />
        <span>
          Accept orders from {label}
          <span className="block text-xs text-muted-foreground">
            Nothing is accepted while this is off, even with a valid signature.
          </span>
        </span>
      </label>

      <SubmitButton label="Save" variant="secondary" />
    </form>
  );
}

/** Imports one order by hand, through the same path a webhook takes. */
export function ImportForm({ channels }: { channels: { value: string; label: string }[] }) {
  const [state, formAction] = useActionState(importOrderAction, INITIAL_STATE);

  const example = JSON.stringify(
    {
      externalId: "SHP-240816-0001",
      buyer: { name: "Ana R.", phone: "0917*****34" },
      lines: [
        {
          sku: "BP-00025",
          name: "Button Pins 25mm",
          quantity: "10",
          unitPrice: "25",
        },
      ],
      total: "250",
    },
    null,
    2,
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <Feedback state={state} />

      <div className="space-y-2">
        <Label htmlFor="import-channel">Channel</Label>
        <select
          id="import-channel"
          name="channel"
          className="flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-56"
        >
          {channels.map((channel) => (
            <option key={channel.value} value={channel.value}>
              {channel.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="import-payload">Order</Label>
        <textarea
          id="import-payload"
          name="payload"
          rows={12}
          defaultValue={example}
          className={textareaClass}
          aria-invalid={state.fieldErrors?.["payload"] ? true : undefined}
        />
        <p className="text-xs text-muted-foreground">
          Prices are taken from this payload, not from the catalogue — the money
          already changed hands on the marketplace, and re-pricing would
          contradict the payout. The line total must equal{" "}
          <span className="font-mono">total</span>, or nothing is imported.
        </p>
        {state.fieldErrors?.["payload"] ? (
          <p id="import-payload-error" className="text-xs text-destructive">
            {state.fieldErrors["payload"].join(" ")}
          </p>
        ) : null}
      </div>

      <SubmitButton label="Import order" />
    </form>
  );
}

/** Retry and ignore, for a payload that did not import. */
export function ExternalOrderActions({
  externalOrderId,
  canRetry,
}: {
  externalOrderId: string;
  canRetry: boolean;
}) {
  const [retryState, retryAction] = useActionState(
    retryImportAction.bind(null, externalOrderId),
    INITIAL_STATE,
  );
  const [ignoreState, ignoreAction] = useActionState(
    ignoreExternalOrderAction.bind(null, externalOrderId),
    INITIAL_STATE,
  );

  const error = retryState.error ?? ignoreState.error;

  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {canRetry ? (
        <>
          <form action={retryAction} className="contents">
            <SubmitButton label="Retry" variant="ghost" size="sm" />
          </form>
          <form action={ignoreAction} className="contents">
            <SubmitButton label="Ignore" variant="ghost" size="sm" />
          </form>
        </>
      ) : null}

      {error === undefined ? null : (
        <span role="alert" className="block text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
