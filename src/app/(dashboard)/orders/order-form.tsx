"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle, Plus, X } from "lucide-react";

import type { OrderFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ORDER_PRIORITY_LABELS, ORDER_SOURCE_LABELS } from "@/lib/orders/labels";

const INITIAL_STATE: OrderFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type ProductOption = {
  id: string;
  sku: string;
  name: string;
  pricingType: string;
  dimensionUnit: string | null;
  priceUnit: string | null;
  /** Current catalogue price, for the estimate only. */
  price: string;
};

export type CustomerOption = { id: string; label: string };
export type StaffOption = { id: string; name: string };

export type OrderLineValues = {
  productId: string;
  quantity: string;
  width: string;
  height: string;
  length: string;
  pages: string;
  hours: string;
  customUnits: string;
  discountType: string;
  discountValue: string;
  notes: string;
};

export type OrderFormValues = {
  customerId: string;
  source: string;
  priority: string;
  dueDate: string;
  assignedToId: string;
  notes: string;
  items: OrderLineValues[];
};

export const EMPTY_LINE: OrderLineValues = {
  productId: "",
  quantity: "1",
  width: "",
  height: "",
  length: "",
  pages: "",
  hours: "",
  customUnits: "",
  discountType: "",
  discountValue: "",
  notes: "",
};

/**
 * Which measurement boxes a pricing type needs.
 *
 * Mirrors what the pricing engine requires. Showing the wrong boxes does not
 * make a bad order — the server rejects a missing measurement by name — but it
 * does waste a round trip, and it teaches people the form is guesswork.
 */
const MEASUREMENTS: Record<
  string,
  readonly (keyof OrderLineValues)[]
> = {
  FIXED: [],
  QUANTITY: [],
  AREA_SQFT: ["width", "height"],
  AREA_SQM: ["width", "height"],
  LENGTH: ["length"],
  PAGES: ["pages"],
  HOURS: ["hours"],
  CUSTOM: ["customUnits"],
};

const MEASUREMENT_LABELS: Record<string, string> = {
  width: "Width",
  height: "Height",
  length: "Length",
  pages: "Pages",
  hours: "Hours",
  customUnits: "Units",
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Pricing...
        </>
      ) : (
        label
      )}
    </Button>
  );
}

/**
 * A rough line estimate for the person typing.
 *
 * Floating point, and deliberately so: this is a preview, never a stored value.
 * The authoritative arithmetic is the pricing engine on the server, which uses
 * Decimal, loads the price from the catalogue and applies the tax configuration
 * in force. This only has to be close enough to catch a typo.
 */
function estimate(line: OrderLineValues, product: ProductOption | undefined): number {
  if (product === undefined) {
    return 0;
  }

  const number = (value: string): number => {
    const parsed = Number.parseFloat(value);

    return Number.isFinite(parsed) ? parsed : 0;
  };

  const quantity = number(line.quantity);
  const price = number(product.price);

  let units = 1;

  switch (product.pricingType) {
    case "AREA_SQFT":
    case "AREA_SQM":
      units = number(line.width) * number(line.height);
      break;
    case "LENGTH":
      units = number(line.length);
      break;
    case "PAGES":
      units = number(line.pages);
      break;
    case "HOURS":
      units = number(line.hours);
      break;
    case "CUSTOM":
      units = number(line.customUnits);
      break;
    default:
      units = 1;
  }

  const gross = price * units * quantity;

  if (line.discountType === "PERCENTAGE") {
    return gross * (1 - number(line.discountValue) / 100);
  }

  if (line.discountType === "AMOUNT") {
    return Math.max(0, gross - number(line.discountValue));
  }

  return gross;
}

function peso(value: number): string {
  return `₱${value.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Create/edit form for an order.
 *
 * The form posts a product and measurements — never a price, a line total or an
 * order total. Those keys are not in the schema at all, so sending one is an
 * error rather than something quietly ignored: the server loads the catalogue
 * price in force and prices the line with the engine.
 */
export function OrderForm({
  action,
  values,
  customers,
  products,
  staff,
  submitLabel,
  cancelHref,
}: {
  action: (
    state: OrderFormState,
    formData: FormData,
  ) => Promise<OrderFormState>;
  values: OrderFormValues;
  customers: CustomerOption[];
  products: ProductOption[];
  staff: StaffOption[];
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [lines, setLines] = useState<OrderLineValues[]>(
    values.items.length === 0 ? [EMPTY_LINE] : values.items,
  );

  const errors = state.fieldErrors;
  const productOf = (id: string): ProductOption | undefined =>
    products.find((product) => product.id === id);

  const update = (index: number, patch: Partial<OrderLineValues>): void => {
    setLines((current) =>
      current.map((line, position) =>
        position === index ? { ...line, ...patch } : line,
      ),
    );
  };

  const total = lines.reduce(
    (sum, line) => sum + estimate(line, productOf(line.productId)),
    0,
  );

  if (customers.length === 0 || products.length === 0) {
    return (
      <div className="space-y-4">
        <Alert role="status">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {customers.length === 0
              ? "There are no customers yet. Add one before raising an order."
              : "No product has a price in force, so nothing can be quoted yet."}
          </AlertDescription>
        </Alert>
        <Link
          href={customers.length === 0 ? "/customers/new" : "/products"}
          className={buttonVariants()}
        >
          {customers.length === 0 ? "Add customer" : "Go to products"}
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2 lg:col-span-2">
          <Label htmlFor="customerId">
            Customer
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <select
            id="customerId"
            name="customerId"
            className={selectClass}
            defaultValue={values.customerId}
            aria-invalid={errors?.["customerId"] ? true : undefined}
          >
            <option value="">Choose a customer</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.label}
              </option>
            ))}
          </select>
          {errors?.["customerId"] ? (
            <p id="customerId-error" className="text-xs text-destructive">
              {errors["customerId"].join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="source">Source</Label>
          <select
            id="source"
            name="source"
            className={selectClass}
            defaultValue={values.source}
          >
            {Object.entries(ORDER_SOURCE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="priority">Priority</Label>
          <select
            id="priority"
            name="priority"
            className={selectClass}
            defaultValue={values.priority}
          >
            {Object.entries(ORDER_PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="dueDate">Due date</Label>
          <Input
            id="dueDate"
            name="dueDate"
            type="date"
            defaultValue={values.dueDate}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignedToId">Assigned to</Label>
          <select
            id="assignedToId"
            name="assignedToId"
            className={selectClass}
            defaultValue={values.assignedToId}
          >
            <option value="">Nobody yet</option>
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Lines</legend>

        {errors?.["items"] ? (
          <p id="items-error" className="text-xs text-destructive">
            {errors["items"].join(" ")}
          </p>
        ) : null}

        <div className="space-y-3">
          {lines.map((line, index) => {
            const product = productOf(line.productId);
            const needed =
              product === undefined
                ? []
                : (MEASUREMENTS[product.pricingType] ?? []);

            return (
              <div key={index} className="space-y-3 rounded-card border p-3">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor={`items-${index}-product`} className="text-xs">
                      Product
                    </Label>
                    <select
                      id={`items-${index}-product`}
                      name={`items[${index}].productId`}
                      className={selectClass}
                      value={line.productId}
                      onChange={(event) => {
                        update(index, { productId: event.target.value });
                      }}
                    >
                      <option value="">Choose a product</option>
                      {products.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name} ({option.sku})
                        </option>
                      ))}
                    </select>
                    {product === undefined ? null : (
                      <p className="text-xs text-muted-foreground">
                        {peso(Number.parseFloat(product.price))}
                        {product.priceUnit === null
                          ? ""
                          : ` per ${product.priceUnit}`}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`items-${index}-quantity`} className="text-xs">
                      Quantity
                    </Label>
                    <Input
                      id={`items-${index}-quantity`}
                      name={`items[${index}].quantity`}
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(event) => {
                        update(index, { quantity: event.target.value });
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <span className="text-sm font-medium tabular-nums whitespace-nowrap">
                      {peso(estimate(line, product))}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove line ${index + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => {
                        setLines((current) =>
                          current.filter((_, position) => position !== index),
                        );
                      }}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {needed.length === 0 ? null : (
                  <div className="grid gap-3 sm:grid-cols-4">
                    {needed.map((measurement) => (
                      <div key={measurement} className="space-y-1.5">
                        <Label
                          htmlFor={`items-${index}-${measurement}`}
                          className="text-xs"
                        >
                          {MEASUREMENT_LABELS[measurement] ?? measurement}
                          {product?.dimensionUnit === null ||
                          product === undefined ||
                          (measurement !== "width" &&
                            measurement !== "height" &&
                            measurement !== "length")
                            ? ""
                            : ` (${product.dimensionUnit})`}
                        </Label>
                        <Input
                          id={`items-${index}-${measurement}`}
                          name={`items[${index}].${measurement}`}
                          inputMode="decimal"
                          value={line[measurement]}
                          onChange={(event) => {
                            update(index, {
                              [measurement]: event.target.value,
                            } as Partial<OrderLineValues>);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor={`items-${index}-discountType`} className="text-xs">
                      Discount
                    </Label>
                    <select
                      id={`items-${index}-discountType`}
                      name={`items[${index}].discountType`}
                      className={selectClass}
                      value={line.discountType}
                      onChange={(event) => {
                        update(index, { discountType: event.target.value });
                      }}
                    >
                      <option value="">None</option>
                      <option value="PERCENTAGE">Percentage</option>
                      <option value="AMOUNT">Amount (₱)</option>
                    </select>
                  </div>

                  {line.discountType === "" ? null : (
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`items-${index}-discountValue`}
                        className="text-xs"
                      >
                        {line.discountType === "PERCENTAGE" ? "Percent" : "Pesos"}
                      </Label>
                      <Input
                        id={`items-${index}-discountValue`}
                        name={`items[${index}].discountValue`}
                        inputMode="decimal"
                        value={line.discountValue}
                        onChange={(event) => {
                          update(index, { discountValue: event.target.value });
                        }}
                      />
                    </div>
                  )}

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor={`items-${index}-notes`} className="text-xs">
                      Line notes
                    </Label>
                    <Input
                      id={`items-${index}-notes`}
                      name={`items[${index}].notes`}
                      value={line.notes}
                      onChange={(event) => {
                        update(index, { notes: event.target.value });
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setLines((current) => [...current, EMPTY_LINE]);
            }}
          >
            <Plus aria-hidden="true" />
            Add line
          </Button>

          <p className="text-sm text-muted-foreground">
            Estimated total{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {peso(total)}
            </span>{" "}
            — the server prices this from the catalogue when you save.
          </p>
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="notes">Order notes</Label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={values.notes}
          className="flex w-full rounded-field border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>

      <div className="flex items-center gap-3">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
