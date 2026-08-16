import { z } from "zod";

import { parseDecimal } from "@/lib/money";

/**
 * The marketplace adapter boundary (PROJECT_SPEC.md §58).
 *
 * Every channel speaks its own dialect. Rather than teach the rest of the
 * system four of them, each adapter turns a payload into one **normalised
 * order** and nothing downstream ever sees a Shopee or TikTok field name again.
 *
 * Pure: a payload in, a normalised order or an error out. No database, no
 * network, so a real payload captured from a live shop can be replayed through
 * this in a test.
 */

export const INTEGRATION_CHANNELS = ["SHOPEE", "TIKTOK_SHOP"] as const;

export type IntegrationChannel = (typeof INTEGRATION_CHANNELS)[number];

export const CHANNEL_LABELS: Record<IntegrationChannel, string> = {
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
};

export class AdapterError extends Error {
  readonly channel: IntegrationChannel;

  constructor(channel: IntegrationChannel, message: string) {
    super(message);
    this.name = "AdapterError";
    this.channel = channel;
  }
}

const money = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => {
    const parsed = parseDecimal(value);

    return parsed !== null && !parsed.isNegative();
  }, "Not a usable amount")
  .transform((value) => String(value));

const quantity = z
  .union([z.string().trim().min(1), z.number()])
  .refine((value) => {
    const parsed = parseDecimal(value);

    return parsed !== null && parsed.greaterThan(0);
  }, "Quantity must be greater than zero")
  .transform((value) => String(value));

/**
 * A marketplace order, in this system's terms.
 *
 * Note what it carries that an internal order does not: **prices**. This is the
 * one place a price legitimately comes from outside the catalogue, because the
 * money already changed hands on the marketplace. Re-pricing the line from our
 * own price list would produce a figure that contradicts the payout report, and
 * the payout is the thing the bank will agree with.
 */
export const normalisedOrderSchema = z.strictObject({
  externalId: z.string().trim().min(1, "The marketplace order id is required"),
  placedAt: z.iso.datetime({ offset: true }).optional(),
  buyer: z
    .strictObject({
      name: z.string().trim().max(200).optional(),
      phone: z.string().trim().max(40).optional(),
      address: z.string().trim().max(300).optional(),
    })
    .optional(),
  lines: z
    .array(
      z.strictObject({
        /** Matched against the catalogue by SKU; unmatched lines still import. */
        sku: z.string().trim().max(64).optional(),
        name: z.string().trim().min(1, "A line needs a name").max(200),
        quantity,
        /** What the marketplace charged, per item. */
        unitPrice: money,
        /** Seller-funded discount on the line, if any. */
        discount: money.optional(),
      }),
    )
    .min(1, "An order with no lines is not an order")
    .max(200),
  /** Shipping the buyer paid the seller, when the channel passes it through. */
  shippingFee: money.optional(),
  /** What the marketplace says the buyer paid in total. */
  total: money,
  notes: z.string().trim().max(2000).optional(),
});

export type NormalisedOrder = z.infer<typeof normalisedOrderSchema>;

/** What every channel adapter must provide. */
export type MarketplaceAdapter = {
  channel: IntegrationChannel;
  /** Turns a raw payload into a normalised order, or explains why it cannot. */
  normalise: (payload: unknown) => NormalisedOrder;
};

/**
 * Reads a normalised payload straight through.
 *
 * Both live adapters are stubs until this business holds partner credentials,
 * and a stub that invents a payload shape would be a guess pretending to be an
 * integration. Instead each channel accepts the normalised shape, which is
 * exactly what a real adapter would produce — so when credentials arrive, only
 * the field mapping is new and everything downstream is already proven.
 */
function passthrough(channel: IntegrationChannel): MarketplaceAdapter {
  return {
    channel,
    normalise: (payload) => {
      const parsed = normalisedOrderSchema.safeParse(payload);

      if (!parsed.success) {
        const first = parsed.error.issues[0];

        throw new AdapterError(
          channel,
          first === undefined
            ? "The payload could not be read."
            : `${first.path.join(".") || "payload"}: ${first.message}`,
        );
      }

      return parsed.data;
    },
  };
}

const ADAPTERS: Record<IntegrationChannel, MarketplaceAdapter> = {
  SHOPEE: passthrough("SHOPEE"),
  TIKTOK_SHOP: passthrough("TIKTOK_SHOP"),
};

export function adapterFor(channel: IntegrationChannel): MarketplaceAdapter {
  return ADAPTERS[channel];
}

/** `true` when the string names a channel this system knows. */
export function isChannel(value: string): value is IntegrationChannel {
  return (INTEGRATION_CHANNELS as readonly string[]).includes(value);
}
