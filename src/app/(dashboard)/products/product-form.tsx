"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle } from "lucide-react";

import type { ProductFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isMeasuredPricing,
  LENGTH_UNIT_OPTIONS,
  PRICING_TYPE_LABELS,
  PRICING_TYPE_OPTIONS,
  pricingUnitLabel,
  PRODUCT_TYPE_LABELS,
  PRODUCT_TYPE_OPTIONS,
  TAX_CATEGORY_LABELS,
  TAX_CATEGORY_OPTIONS,
} from "@/lib/catalog/labels";
import { cn } from "@/lib/utils";

const INITIAL_STATE: ProductFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type ProductFormValues = {
  sku: string;
  name: string;
  description: string;
  categoryId: string;
  productType: string;
  pricingType: string;
  taxCategory: string;
  dimensionUnit: string;
  priceUnit: string;
  minimumCharge: string;
  trackInventory: boolean;
  isActive: boolean;
  price: string;
  cost: string;
};

export const EMPTY_PRODUCT: ProductFormValues = {
  sku: "",
  name: "",
  description: "",
  categoryId: "",
  productType: "PRINTING_SERVICE",
  pricingType: "AREA_SQFT",
  taxCategory: "NON_TAXABLE",
  dimensionUnit: "ft",
  priceUnit: "",
  minimumCharge: "",
  trackInventory: false,
  isActive: true,
  price: "",
  cost: "",
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Saving...
        </>
      ) : (
        label
      )}
    </Button>
  );
}

function FieldError({
  name,
  errors,
}: {
  name: string;
  errors: Record<string, string[] | undefined> | undefined;
}) {
  const messages = errors?.[name];

  if (!messages) {
    return null;
  }

  return (
    <p id={`${name}-error`} className="text-xs text-destructive">
      {messages.join(" ")}
    </p>
  );
}

/**
 * Create/edit form for a catalogue product.
 *
 * The price fields appear only when creating. Changing a price afterwards is a
 * separate, dated action — mixing them would invite someone to "correct" a
 * price and silently rewrite what past quotes were based on.
 */
export function ProductForm({
  action,
  values,
  categories,
  submitLabel,
  cancelHref,
  includePrice,
}: {
  action: (
    state: ProductFormState,
    formData: FormData,
  ) => Promise<ProductFormState>;
  values: ProductFormValues;
  categories: { id: string; name: string }[];
  submitLabel: string;
  cancelHref: string;
  includePrice: boolean;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [pricingType, setPricingType] = useState(values.pricingType);

  const isMeasured = isMeasuredPricing(pricingType);
  const isLength = pricingType === "LENGTH";

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Identity</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sku">
              SKU
              <span className="text-destructive" aria-hidden="true">
                {" "}
                *
              </span>
            </Label>
            <Input
              id="sku"
              name="sku"
              defaultValue={values.sku}
              placeholder="TARP-STD"
              aria-invalid={state.fieldErrors?.["sku"] ? true : undefined}
            />
            <FieldError name="sku" errors={state.fieldErrors} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="name">
              Name
              <span className="text-destructive" aria-hidden="true">
                {" "}
                *
              </span>
            </Label>
            <Input
              id="name"
              name="name"
              defaultValue={values.name}
              placeholder="Tarpaulin Printing"
              aria-invalid={state.fieldErrors?.["name"] ? true : undefined}
            />
            <FieldError name="name" errors={state.fieldErrors} />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="description">Description</Label>
            <textarea
              id="description"
              name="description"
              rows={3}
              defaultValue={values.description}
              className={cn(selectClass, "h-auto py-2")}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="categoryId">Category</Label>
            <select
              id="categoryId"
              name="categoryId"
              className={selectClass}
              defaultValue={values.categoryId}
            >
              <option value="">Uncategorised</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="productType">Product type</Label>
            <select
              id="productType"
              name="productType"
              className={selectClass}
              defaultValue={values.productType}
            >
              {PRODUCT_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {PRODUCT_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Pricing</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="pricingType">How it is priced</Label>
            <select
              id="pricingType"
              name="pricingType"
              className={selectClass}
              value={pricingType}
              onChange={(event) => {
                setPricingType(event.target.value);
              }}
            >
              {PRICING_TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {PRICING_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          {isMeasured ? (
            <div className="space-y-2">
              <Label htmlFor="dimensionUnit">
                Measurements entered in
                <span className="text-destructive" aria-hidden="true">
                  {" "}
                  *
                </span>
              </Label>
              <select
                id="dimensionUnit"
                name="dimensionUnit"
                className={selectClass}
                defaultValue={values.dimensionUnit || "ft"}
              >
                {LENGTH_UNIT_OPTIONS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <FieldError name="dimensionUnit" errors={state.fieldErrors} />
            </div>
          ) : (
            <input type="hidden" name="dimensionUnit" value="" />
          )}

          {isLength ? (
            <div className="space-y-2">
              <Label htmlFor="priceUnit">Priced per</Label>
              <select
                id="priceUnit"
                name="priceUnit"
                className={selectClass}
                defaultValue={values.priceUnit}
              >
                <option value="">Same as measurement unit</option>
                {LENGTH_UNIT_OPTIONS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                For material measured in one unit but sold in another — vinyl cut
                in centimetres, sold per metre.
              </p>
              <FieldError name="priceUnit" errors={state.fieldErrors} />
            </div>
          ) : (
            <input type="hidden" name="priceUnit" value="" />
          )}

          {includePrice ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="price">
                  Price per {pricingUnitLabel(pricingType)} (₱)
                  <span className="text-destructive" aria-hidden="true">
                    {" "}
                    *
                  </span>
                </Label>
                <Input
                  id="price"
                  name="price"
                  inputMode="decimal"
                  defaultValue={values.price}
                  placeholder="150.00"
                  aria-invalid={state.fieldErrors?.["price"] ? true : undefined}
                />
                <FieldError name="price" errors={state.fieldErrors} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="cost">Cost per unit (₱)</Label>
                <Input
                  id="cost"
                  name="cost"
                  inputMode="decimal"
                  defaultValue={values.cost}
                />
                <p className="text-xs text-muted-foreground">
                  Optional. Used for margin reporting, never shown to customers.
                </p>
                <FieldError name="cost" errors={state.fieldErrors} />
              </div>
            </>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="minimumCharge">Minimum charge (₱)</Label>
            <Input
              id="minimumCharge"
              name="minimumCharge"
              inputMode="decimal"
              defaultValue={values.minimumCharge}
            />
            <p className="text-xs text-muted-foreground">
              Optional floor for a line, whatever the measurements work out to.
            </p>
            <FieldError name="minimumCharge" errors={state.fieldErrors} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="taxCategory">Tax treatment</Label>
            <select
              id="taxCategory"
              name="taxCategory"
              className={selectClass}
              defaultValue={values.taxCategory}
            >
              {TAX_CATEGORY_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {TAX_CATEGORY_LABELS[value]}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              The business is non-VAT, so lines carry no tax. This is recorded
              for reporting and for a future change of registration.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">Options</h2>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="trackInventory"
            defaultChecked={values.trackInventory}
            className="size-4"
          />
          Track inventory for this product
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={values.isActive}
            className="size-4"
          />
          Active — available to sell
        </label>
      </section>

      <div className="flex items-center gap-3">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
