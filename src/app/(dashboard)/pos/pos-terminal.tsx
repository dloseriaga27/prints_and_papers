"use client";

import { Fragment, useActionState, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  LoaderCircle,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
} from "lucide-react";

import { checkoutAction, type PosFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

const INITIAL_STATE: PosFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type PosProduct = {
  id: string;
  sku: string;
  name: string;
  pricingType: string;
  dimensionUnit: string | null;
  priceUnit: string | null;
  price: string;
  categoryId: string | null;
  categoryName: string | null;
  /** The catalogue's own ordering, so the chips match the products screen. */
  categorySort: number | null;
};

/** The bucket for products with no category. Never a real category id. */
const UNCATEGORISED = "__none__";

export type PosCustomer = { id: string; label: string };

const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "GCASH", label: "GCash" },
  { value: "MAYA", label: "Maya" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
] as const;

/** Methods whose money lands elsewhere and must be reconcilable. */
const REFERENCE_REQUIRED = new Set(["GCASH", "MAYA", "BANK_TRANSFER", "CARD"]);

/** Which measurement boxes a pricing type needs. Mirrors the pricing engine. */
const MEASUREMENTS: Record<string, readonly MeasurementKey[]> = {
  FIXED: [],
  QUANTITY: [],
  AREA_SQFT: ["width", "height"],
  AREA_SQM: ["width", "height"],
  LENGTH: ["length"],
  PAGES: ["pages"],
  HOURS: ["hours"],
  CUSTOM: ["customUnits"],
};

type MeasurementKey =
  "width" | "height" | "length" | "pages" | "hours" | "customUnits";

const MEASUREMENT_LABELS: Record<MeasurementKey, string> = {
  width: "Width",
  height: "Height",
  length: "Length",
  pages: "Pages",
  hours: "Hours",
  customUnits: "Units",
};

type CartLine = {
  product: PosProduct;
  quantity: string;
  width: string;
  height: string;
  length: string;
  pages: string;
  hours: string;
  customUnits: string;
  discountType: "" | "PERCENTAGE" | "AMOUNT";
  discountValue: string;
};

/**
 * The tax treatment in force, resolved by the server.
 *
 * Passed in rather than assumed, because it is exactly what this codebase
 * refuses to hard-code: under the shop's non-VAT registration the rate is zero
 * and nothing is added to a line, but if the business ever registers for VAT
 * the preview has to follow without an edit here.
 */
export type LineTax = {
  /** Percent, e.g. "12". "0" when nothing is added to a line. */
  rate: string;
  /** True when the price already includes the tax. */
  inclusive: boolean;
};

type Tender = {
  method: string;
  amount: string;
  referenceNumber: string;
};

function number(value: string): number {
  const parsed = Number.parseFloat(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

function peso(value: number): string {
  return `₱${value.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Centavos, so the displayed lines add up to the displayed subtotal. */
function centavos(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * A rough line subtotal for the cashier, before discount and tax.
 *
 * Floating point, and deliberately so: this is what the customer is told while
 * the sale is being rung up, but it is never what is charged. The server
 * re-prices the whole cart from the catalogue with Decimal arithmetic and
 * checks the payment against *that* figure (CLAUDE.md — "POS totals must be
 * recalculated on the server").
 */
function lineSubtotal(line: CartLine): number {
  const price = number(line.product.price);
  const quantity = number(line.quantity);

  let units = 1;

  switch (line.product.pricingType) {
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

  return centavos(price * units * quantity);
}

/**
 * What the discount takes off the line.
 *
 * Capped at the line, matching the engine — which rejects an absolute discount
 * larger than the line rather than clamping it. The preview shows the capped
 * figure; the server is the one that refuses the sale.
 */
function lineDiscount(line: CartLine): number {
  if (line.discountType === "" || line.discountValue.trim() === "") {
    return 0;
  }

  const subtotal = lineSubtotal(line);
  const value = number(line.discountValue);
  const amount =
    line.discountType === "PERCENTAGE" ? (subtotal * value) / 100 : value;

  return centavos(Math.min(Math.max(0, amount), subtotal));
}

/** The line after its discount, before tax. */
function lineNet(line: CartLine): number {
  return centavos(lineSubtotal(line) - lineDiscount(line));
}

/**
 * Works out what each tender actually pays, and what comes back as change.
 *
 * **Cash is the only method that can exceed what is owed.** The customer hands
 * over a ₱1,000 note for an ₱800 sale and takes ₱200 back, so the figure the
 * cashier keys is what was *received*, and only the part that settles the sale
 * is recorded — booking the whole note would put ₱200 of revenue in the books
 * that the shop never earned.
 *
 * Every other method transfers an exact amount. An overpaid GCash transfer is a
 * data-entry error, not change, so it is passed through untouched and the
 * server refuses it.
 */
function applyTenders(
  tenders: readonly Tender[],
  total: number,
): { applied: number[]; paid: number; change: number } {
  let remaining = total;
  const applied: number[] = [];
  let change = 0;

  for (const tender of tenders) {
    const received = number(tender.amount);

    if (tender.method === "CASH") {
      const settles = Math.min(received, Math.max(0, remaining));

      applied.push(centavos(settles));
      change = centavos(change + received - settles);
      remaining = centavos(remaining - settles);

      continue;
    }

    applied.push(centavos(received));
    remaining = centavos(remaining - received);
  }

  return {
    applied,
    paid: centavos(applied.reduce((sum, amount) => sum + amount, 0)),
    change,
  };
}

function CompleteButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      size="lg"
      className="w-full"
      disabled={pending || disabled}
    >
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Completing...
        </>
      ) : (
        "Complete sale"
      )}
    </Button>
  );
}

/**
 * The point of sale.
 *
 * Laid out as PROJECT_SPEC.md §19 describes, in two columns. The left is the
 * working area — search, the product grid, and directly beneath it the cart
 * those products fill, so adding a line and correcting its measurements is one
 * downward glance. The right is the money, and it is sticky: the total, the
 * payment and the complete button stay in view however long the cart runs.
 *
 * The cart is posted as one JSON payload carrying products, measurements and
 * what was tendered — and no prices at all.
 */
export function PosTerminal({
  customers,
  products,
  walkInCustomerId,
  lineTax,
}: {
  customers: PosCustomer[];
  products: PosProduct[];
  walkInCustomerId: string | null;
  lineTax: LineTax;
}) {
  const [state, formAction] = useActionState(checkoutAction, INITIAL_STATE);
  const [search, setSearch] = useState("");
  /** `null` is every category. */
  const [category, setCategory] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState(walkInCustomerId ?? "");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [tenders, setTenders] = useState<Tender[]>([
    { method: "CASH", amount: "", referenceNumber: "" },
  ]);
  const [notes, setNotes] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerAddress, setBuyerAddress] = useState("");
  /**
   * Which cart row is open for editing.
   *
   * A row that still needs its measurements opens itself when it is added —
   * hiding a required field behind an icon is how a sale reaches the server
   * missing the one thing it cannot be priced without.
   */
  const [editing, setEditing] = useState<number | null>(null);

  /**
   * The category chips, in the catalogue's own order.
   *
   * Derived from the products rather than fetched separately, so a category
   * with nothing sellable in it never appears — an empty chip at the counter is
   * a dead end someone taps once and never trusts again.
   */
  const categories = useMemo(() => {
    const buckets = new Map<
      string,
      { id: string; name: string; sort: number; count: number }
    >();

    for (const product of products) {
      const id = product.categoryId ?? UNCATEGORISED;
      const existing = buckets.get(id);

      if (existing !== undefined) {
        existing.count += 1;
        continue;
      }

      buckets.set(id, {
        id,
        name: product.categoryName ?? "Uncategorised",
        // Uncategorised sorts last, whatever the others do.
        sort: product.categorySort ?? Number.MAX_SAFE_INTEGER,
        count: 1,
      });
    }

    return [...buckets.values()].sort(
      (a, b) => a.sort - b.sort || a.name.localeCompare(b.name),
    );
  }, [products]);

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();

    return products.filter((product) => {
      // A search looks across the whole catalogue: someone typing a SKU knows
      // what they want and should not have to guess its category first.
      const inCategory =
        term !== "" ||
        category === null ||
        (product.categoryId ?? UNCATEGORISED) === category;

      const matchesTerm =
        term === "" ||
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term);

      return inCategory && matchesTerm;
    });
  }, [products, search, category]);

  // The cart summary the spec asks for: subtotal, discount, tax, total
  // (PROJECT_SPEC.md §19). Every figure here is an estimate — the server
  // recomputes all of them from the catalogue when the sale is completed.
  const subtotal = centavos(
    lines.reduce((sum, line) => sum + lineSubtotal(line), 0),
  );
  const discountTotal = centavos(
    lines.reduce((sum, line) => sum + lineDiscount(line), 0),
  );
  const netTotal = centavos(
    lines.reduce((sum, line) => sum + lineNet(line), 0),
  );

  const taxRate = number(lineTax.rate);
  // Exclusive tax is added on top; inclusive tax is already inside the net and
  // is derived by subtraction, which is how the engine keeps base + tax == net.
  const taxTotal =
    taxRate === 0
      ? 0
      : lineTax.inclusive
        ? centavos(netTotal - netTotal / (1 + taxRate / 100))
        : centavos((netTotal * taxRate) / 100);
  const total = lineTax.inclusive ? netTotal : centavos(netTotal + taxTotal);

  // Change falls out of the cash figure automatically — there is no separate
  // "tendered" box to keep in step with the payment.
  const { applied, paid, change } = applyTenders(tenders, total);
  const balance = Math.max(0, centavos(total - paid));

  const addProduct = (product: PosProduct): void => {
    const needsMeasurements =
      (MEASUREMENTS[product.pricingType] ?? []).length > 0;

    setLines((current) => {
      // Open the new row straight away when it cannot be priced without a
      // measurement; otherwise leave the list compact.
      setEditing(needsMeasurements ? current.length : null);

      return [
        ...current,
        {
          product,
          quantity: "1",
          width: "",
          height: "",
          length: "",
          pages: "",
          hours: "",
          customUnits: "",
          discountType: "",
          discountValue: "",
        },
      ];
    });
  };

  const removeLine = (index: number): void => {
    setLines((current) => current.filter((_, position) => position !== index));
    setEditing(null);
  };

  /** The measurements on a line, as the cashier would say them aloud. */
  const measurementSummary = (line: CartLine): string | null => {
    const needed = MEASUREMENTS[line.product.pricingType] ?? [];

    if (needed.length === 0) {
      return null;
    }

    const unit = line.product.dimensionUnit ?? "";
    const values = needed.map((measurement) => line[measurement]);

    if (values.some((value) => value.trim() === "")) {
      return null;
    }

    return values.map((value) => `${value}${unit}`).join(" × ");
  };

  const updateLine = (index: number, patch: Partial<CartLine>): void => {
    setLines((current) =>
      current.map((line, position) =>
        position === index ? { ...line, ...patch } : line,
      ),
    );
  };

  const updateTender = (index: number, patch: Partial<Tender>): void => {
    setTenders((current) =>
      current.map((tender, position) =>
        position === index ? { ...tender, ...patch } : tender,
      ),
    );
  };

  /**
   * Buyer details only ever accompany a walk-in.
   *
   * For a named customer the record is authoritative, and letting the counter
   * type a different name onto the document would be a quiet way to misidentify
   * a buyer on a financial record.
   */
  const isWalkIn = walkInCustomerId !== null && customerId === walkInCustomerId;
  const buyer = {
    ...(buyerName.trim() === "" ? {} : { name: buyerName }),
    ...(buyerPhone.trim() === "" ? {} : { phone: buyerPhone }),
    ...(buyerAddress.trim() === "" ? {} : { address: buyerAddress }),
  };

  /** The payload the server validates. Products, measurements, money in — no prices. */
  const cart = JSON.stringify({
    customerId,
    ...(isWalkIn && Object.keys(buyer).length > 0 ? { buyer } : {}),
    items: lines.map((line) => ({
      productId: line.product.id,
      quantity: line.quantity,
      ...(line.width === "" ? {} : { width: line.width }),
      ...(line.height === "" ? {} : { height: line.height }),
      ...(line.length === "" ? {} : { length: line.length }),
      ...(line.pages === "" ? {} : { pages: line.pages }),
      ...(line.hours === "" ? {} : { hours: line.hours }),
      ...(line.customUnits === "" ? {} : { customUnits: line.customUnits }),
      ...(line.discountType === "" || line.discountValue.trim() === ""
        ? {}
        : {
            discountType: line.discountType,
            discountValue: line.discountValue,
          }),
    })),
    // What is *applied*, not what was handed over: change never reaches the
    // server, because change is not a payment.
    payments: tenders
      .map((tender, index) => ({ tender, amount: applied[index] ?? 0 }))
      .filter((entry) => entry.amount > 0)
      .map((entry) => ({
        method: entry.tender.method,
        amount: entry.amount.toFixed(2),
        ...(entry.tender.referenceNumber.trim() === ""
          ? {}
          : { referenceNumber: entry.tender.referenceNumber }),
      })),
    ...(notes.trim() === "" ? {} : { notes }),
  });

  // A completed sale clears the terminal by showing the receipt panel instead:
  // the next customer starts from a blank cart, and the cashier still has the
  // document number in front of them.
  if (state.sale !== undefined) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <Alert role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{state.success}</AlertDescription>
        </Alert>

        <div className="rounded-card border p-6 text-center">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            Document
          </p>
          <p className="font-mono text-2xl font-bold">
            {state.sale.documentNumber}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Order {state.sale.orderNumber}
          </p>

          <dl className="mt-4 space-y-1 text-left text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Paid</dt>
              <dd className="tabular-nums">{peso(number(state.sale.paid))}</dd>
            </div>
            {state.sale.balance === "0.00" ? null : (
              <div className="flex justify-between font-medium text-ink-yellow">
                <dt>Outstanding</dt>
                <dd className="tabular-nums">
                  {peso(number(state.sale.balance))}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              href={`/pos/receipt/${state.sale.documentId}`}
              className={buttonVariants()}
            >
              <Receipt aria-hidden="true" />
              Open receipt
            </Link>
            <Link
              href={`/orders/${state.sale.orderId}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              View order
            </Link>
            <Link href="/pos" className={buttonVariants({ variant: "ghost" })}>
              New sale
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="cart" value={cart} />

      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      {/*
        `items-start` matters: a grid stretches its children by default, which
        would make the right column full-height and leave `sticky` nothing to
        stick within.
      */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: search, the product grid, then the cart it fills. */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pos-search" className="text-xs">
              Search products
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="pos-search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
                placeholder="Name or SKU"
                className="pl-9"
                autoFocus
              />
            </div>
          </div>

          {/*
            Categories as a scrollable row of chips rather than a select: at a
            counter, one tap beats open-scan-choose-close, and the counts mean
            nobody taps into an empty shelf.
          */}
          {categories.length < 2 ? null : (
            <div
              className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
              role="group"
              aria-label="Product categories"
            >
              <button
                type="button"
                onClick={() => {
                  setCategory(null);
                }}
                aria-pressed={category === null}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  category === null
                    ? "border-primary bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                All
                <span className="ml-1.5 tabular-nums opacity-70">
                  {products.length}
                </span>
              </button>

              {categories.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setCategory(entry.id);
                  }}
                  aria-pressed={category === entry.id}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                    category === entry.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {entry.name}
                  <span className="ml-1.5 tabular-nums opacity-70">
                    {entry.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/*
            Everything that matches is shown — no silent cap. A product the
            cashier can see they have but cannot find is worse than a longer
            list, so the grid scrolls instead of truncating.
          */}
          <div className="grid max-h-[30rem] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
            {matches.length === 0 ? (
              <p className="col-span-full py-8 text-center text-sm text-muted-foreground">
                {search.trim() === ""
                  ? "Nothing sellable in this category."
                  : `Nothing matches “${search}”.`}
              </p>
            ) : (
              matches.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => {
                    addProduct(product);
                  }}
                  className="rounded-card border p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40"
                >
                  <p className="truncate text-sm font-medium">{product.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {product.sku}
                  </p>
                  {/* Shown while searching, because a search crosses
                      categories and the answer is easier to trust with its
                      shelf named. */}
                  {search.trim() === "" || product.categoryName === null ? null : (
                    <p className="truncate text-[0.65rem] text-muted-foreground">
                      {product.categoryName}
                    </p>
                  )}
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {peso(number(product.price))}
                    {product.priceUnit === null
                      ? ""
                      : ` / ${product.priceUnit}`}
                  </p>
                </button>
              ))
            )}
          </div>

          {/*
            The cart sits directly under the products that fill it, so adding a
            line and then correcting its measurements is one downward glance
            rather than a jump across the screen. It grows with the sale instead
            of scrolling inside a fixed box.
          */}
          <div className="rounded-card border">
            <div className="border-b px-3 py-2">
              <h2 className="text-sm font-semibold">
                Cart{lines.length === 0 ? "" : ` (${lines.length})`}
              </h2>
            </div>

            {lines.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Tap a product to add it.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="w-20" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, index) => {
                      const needed =
                        MEASUREMENTS[line.product.pricingType] ?? [];
                      const measurements = measurementSummary(line);
                      const missing =
                        needed.length > 0 && measurements === null;
                      const open = editing === index;

                      return (
                        <Fragment key={index}>
                          <TableRow>
                            <TableCell>
                              <p className="font-medium">{line.product.name}</p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {line.product.sku}
                              </p>
                              {missing ? (
                                <p className="text-xs font-medium text-ink-yellow">
                                  Needs{" "}
                                  {needed
                                    .map((key) =>
                                      MEASUREMENT_LABELS[key].toLowerCase(),
                                    )
                                    .join(" and ")}
                                </p>
                              ) : measurements === null ? null : (
                                <p className="text-xs text-muted-foreground">
                                  {measurements}
                                </p>
                              )}
                              {lineDiscount(line) === 0 ? null : (
                                <p className="text-xs text-success">
                                  {peso(lineSubtotal(line))} less{" "}
                                  {peso(lineDiscount(line))}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {line.quantity === "" ? "—" : line.quantity}
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">
                              {peso(lineNet(line))}
                            </TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-0.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={
                                    open
                                      ? `Done editing ${line.product.name}`
                                      : `Edit ${line.product.name}`
                                  }
                                  aria-expanded={open}
                                  onClick={() => {
                                    setEditing(open ? null : index);
                                  }}
                                >
                                  {open ? (
                                    <Check aria-hidden="true" />
                                  ) : (
                                    <Pencil aria-hidden="true" />
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Remove ${line.product.name}`}
                                  onClick={() => {
                                    removeLine(index);
                                  }}
                                >
                                  <Trash2 aria-hidden="true" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>

                          {open ? (
                            <TableRow className="hover:bg-transparent">
                              <TableCell colSpan={4} className="bg-muted/40">
                                <div className="space-y-3 py-1">
                                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    <div className="space-y-1">
                                      <Label
                                        htmlFor={`cart-${index}-quantity`}
                                        className="text-[0.65rem]"
                                      >
                                        Qty
                                      </Label>
                                      <Input
                                        id={`cart-${index}-quantity`}
                                        inputMode="decimal"
                                        className="h-8"
                                        value={line.quantity}
                                        onChange={(event) => {
                                          updateLine(index, {
                                            quantity: event.target.value,
                                          });
                                        }}
                                      />
                                    </div>

                                    {needed.map((measurement) => (
                                      <div
                                        key={measurement}
                                        className="space-y-1"
                                      >
                                        <Label
                                          htmlFor={`cart-${index}-${measurement}`}
                                          className="text-[0.65rem]"
                                        >
                                          {MEASUREMENT_LABELS[measurement]}
                                          {line.product.dimensionUnit ===
                                            null ||
                                          (measurement !== "width" &&
                                            measurement !== "height" &&
                                            measurement !== "length")
                                            ? ""
                                            : ` (${line.product.dimensionUnit})`}
                                        </Label>
                                        <Input
                                          id={`cart-${index}-${measurement}`}
                                          inputMode="decimal"
                                          className="h-8"
                                          value={line[measurement]}
                                          onChange={(event) => {
                                            updateLine(index, {
                                              [measurement]: event.target.value,
                                            } as Partial<CartLine>);
                                          }}
                                        />
                                      </div>
                                    ))}

                                    <div className="space-y-1">
                                      <Label
                                        htmlFor={`cart-${index}-discountType`}
                                        className="text-[0.65rem]"
                                      >
                                        Discount
                                      </Label>
                                      <select
                                        id={`cart-${index}-discountType`}
                                        className={`${selectClass} h-8`}
                                        value={line.discountType}
                                        onChange={(event) => {
                                          updateLine(index, {
                                            discountType: event.target
                                              .value as CartLine["discountType"],
                                          });
                                        }}
                                      >
                                        <option value="">None</option>
                                        <option value="PERCENTAGE">%</option>
                                        <option value="AMOUNT">₱</option>
                                      </select>
                                    </div>

                                    {line.discountType === "" ? null : (
                                      <div className="space-y-1">
                                        <Label
                                          htmlFor={`cart-${index}-discountValue`}
                                          className="text-[0.65rem]"
                                        >
                                          {line.discountType === "PERCENTAGE"
                                            ? "Percent off"
                                            : "Pesos off"}
                                        </Label>
                                        <Input
                                          id={`cart-${index}-discountValue`}
                                          inputMode="decimal"
                                          className="h-8"
                                          value={line.discountValue}
                                          onChange={(event) => {
                                            updateLine(index, {
                                              discountValue: event.target.value,
                                            });
                                          }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>

        {/*
          Right: the money. Sticky, so the total, the payment and the complete
          button stay in view however far the product grid and the cart run on
          — a cashier should never have to scroll back up to take payment.
          It scrolls internally if it ever outgrows the viewport.
        */}
        <div className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)] lg:overflow-y-auto">
          <div className="space-y-1.5">
            <Label htmlFor="pos-customer" className="text-xs">
              Customer
            </Label>
            <select
              id="pos-customer"
              className={selectClass}
              value={customerId}
              onChange={(event) => {
                setCustomerId(event.target.value);
              }}
            >
              <option value="">Choose a customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.label}
                </option>
              ))}
            </select>
          </div>

          {/*
            Shown only for a walk-in. Every field is optional — someone who
            gives nothing still gets a document — but a name typed here is
            printed on the document instead of "Walk-in customer", which is
            what a buyer's copy is for. It does not create a customer record:
            one row per counter sale would make the customer list unusable.
          */}
          {isWalkIn ? (
            <details className="rounded-card border px-3 py-2" open={false}>
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Walk-in details (optional)
              </summary>

              <div className="mt-3 space-y-2">
                <div className="space-y-1">
                  <Label htmlFor="buyer-name" className="text-[0.65rem]">
                    Name
                  </Label>
                  <Input
                    id="buyer-name"
                    className="h-9"
                    value={buyerName}
                    onChange={(event) => {
                      setBuyerName(event.target.value);
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="buyer-phone" className="text-[0.65rem]">
                    Contact number
                  </Label>
                  <Input
                    id="buyer-phone"
                    className="h-9"
                    inputMode="tel"
                    value={buyerPhone}
                    onChange={(event) => {
                      setBuyerPhone(event.target.value);
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="buyer-address" className="text-[0.65rem]">
                    Address
                  </Label>
                  <Input
                    id="buyer-address"
                    className="h-9"
                    value={buyerAddress}
                    onChange={(event) => {
                      setBuyerAddress(event.target.value);
                    }}
                  />
                </div>

                <p className="text-[0.65rem] text-muted-foreground">
                  Printed on this document only. To keep a customer on file, add
                  them in Customers and pick them above.
                </p>
              </div>
            </details>
          ) : null}

          <div className="space-y-3 rounded-card border p-3">
            {/*
                The breakdown PROJECT_SPEC.md §19 asks for. Tax shows ₱0.00
                under the shop's non-VAT registration — that is the correct
                figure, not a missing one: the percentage tax is the seller's
                own tax on gross sales and never appears on a customer's line.
              */}
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums" data-testid="pos-subtotal">
                  {peso(subtotal)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd
                  className={`tabular-nums ${discountTotal > 0 ? "text-success" : ""}`}
                  data-testid="pos-discount"
                >
                  {discountTotal === 0 ? peso(0) : `-${peso(discountTotal)}`}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tax</dt>
                <dd className="tabular-nums" data-testid="pos-tax">
                  {peso(taxTotal)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between border-t pt-1.5">
                <dt className="text-sm font-medium">Total</dt>
                <dd
                  className="text-2xl font-bold tabular-nums"
                  data-testid="pos-total"
                >
                  {peso(total)}
                </dd>
              </div>
            </dl>

            {/*
                Labelled an estimate because it is one. The server re-prices the
                cart from the catalogue and the payment is checked against that.
              */}
            <p className="text-[0.65rem] text-muted-foreground">
              Estimate — the server prices the sale from the catalogue.
            </p>

            <div className="space-y-2">
              {tenders.map((tender, index) => (
                <div key={index} className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label
                        htmlFor={`tender-${index}-method`}
                        className="text-[0.65rem]"
                      >
                        Method
                      </Label>
                      <select
                        id={`tender-${index}-method`}
                        className={`${selectClass} h-9`}
                        value={tender.method}
                        onChange={(event) => {
                          updateTender(index, { method: event.target.value });
                        }}
                      >
                        {PAYMENT_METHODS.map((method) => (
                          <option key={method.value} value={method.value}>
                            {method.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label
                        htmlFor={`tender-${index}-amount`}
                        className="text-[0.65rem]"
                      >
                        {tender.method === "CASH" ? "Cash received" : "Amount"}
                      </Label>
                      <Input
                        id={`tender-${index}-amount`}
                        inputMode="decimal"
                        className="h-9"
                        value={tender.amount}
                        onChange={(event) => {
                          updateTender(index, { amount: event.target.value });
                        }}
                      />
                    </div>
                  </div>

                  {/*
                    Cash can exceed what is owed — the customer hands over a note
                    and takes change. Only the part that settles the sale is
                    recorded, and the row says so rather than leaving the cashier
                    to wonder why the applied figure is lower than what they keyed.
                  */}
                  {tender.method === "CASH" &&
                  number(tender.amount) > (applied[index] ?? 0) ? (
                    <p className="text-[0.65rem] text-muted-foreground">
                      {peso(applied[index] ?? 0)} applied,{" "}
                      {peso(number(tender.amount) - (applied[index] ?? 0))}{" "}
                      change
                    </p>
                  ) : null}

                  {REFERENCE_REQUIRED.has(tender.method) ? (
                    <div className="space-y-1">
                      <Label
                        htmlFor={`tender-${index}-reference`}
                        className="text-[0.65rem]"
                      >
                        Reference number
                      </Label>
                      <Input
                        id={`tender-${index}-reference`}
                        className="h-9"
                        value={tender.referenceNumber}
                        onChange={(event) => {
                          updateTender(index, {
                            referenceNumber: event.target.value,
                          });
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              ))}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setTenders((current) => [
                      ...current,
                      { method: "CASH", amount: "", referenceNumber: "" },
                    ]);
                  }}
                >
                  <Plus aria-hidden="true" />
                  Split payment
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setTenders([
                      {
                        method: tenders[0]?.method ?? "CASH",
                        amount: total.toFixed(2),
                        referenceNumber: tenders[0]?.referenceNumber ?? "",
                      },
                    ]);
                  }}
                  disabled={lines.length === 0}
                >
                  Exact amount
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Clear payment"
                  onClick={() => {
                    setTenders([
                      { method: "CASH", amount: "", referenceNumber: "" },
                    ]);
                  }}
                  disabled={paid === 0 && tenders.length === 1}
                >
                  Clear
                </Button>
              </div>
            </div>

            <dl className="space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Applied</dt>
                <dd className="tabular-nums" data-testid="pos-applied">
                  {peso(paid)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Balance</dt>
                <dd
                  className={`tabular-nums ${balance > 0 ? "font-semibold text-ink-yellow" : ""}`}
                  data-testid="pos-balance"
                >
                  {peso(balance)}
                </dd>
              </div>
              {/*
                  Always shown, not only when there is change to give: a blank
                  line where a figure should be reads as a missing figure, and
                  the cashier is counting money out of a drawer.
                */}
              <div
                className={`flex justify-between ${change > 0 ? "font-semibold" : "text-muted-foreground"}`}
              >
                <dt>Change</dt>
                <dd className="tabular-nums" data-testid="pos-change">
                  {peso(change)}
                </dd>
              </div>
            </dl>

            <div className="space-y-1">
              <Label htmlFor="pos-notes" className="text-[0.65rem]">
                Notes
              </Label>
              <Input
                id="pos-notes"
                className="h-9"
                value={notes}
                onChange={(event) => {
                  setNotes(event.target.value);
                }}
              />
            </div>

            <CompleteButton
              disabled={lines.length === 0 || customerId === "" || paid <= 0}
            />
          </div>
        </div>
      </div>
    </form>
  );
}
