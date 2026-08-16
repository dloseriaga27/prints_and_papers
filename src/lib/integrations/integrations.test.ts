import { describe, expect, it } from "vitest";

import { IntegrationChannel } from "@/generated/prisma/enums";

import {
  adapterFor,
  AdapterError,
  CHANNEL_LABELS,
  INTEGRATION_CHANNELS,
  isChannel,
  normalisedOrderSchema,
} from "./adapter";
import { sign, verifySignature } from "./signature";

/**
 * The marketplace boundary.
 *
 * The signature is the whole of the authentication on the webhook, and the
 * adapter is the only place a price legitimately enters this system from
 * outside — so both are tested for what they *refuse*.
 */

const ORDER = {
  externalId: "SHP-240816-0001",
  buyer: { name: "Ana R.", phone: "0917*****34" },
  lines: [
    { sku: "BP-00025", name: "Button Pins 25mm", quantity: "10", unitPrice: "25" },
  ],
  total: "250",
};

describe("adapter", () => {
  it("normalises a well-formed order", () => {
    const order = adapterFor("SHOPEE").normalise(ORDER);

    expect(order.externalId).toBe("SHP-240816-0001");
    expect(order.lines).toHaveLength(1);
    expect(order.total).toBe("250");
  });

  it("refuses an order with no external id", () => {
    expect(() =>
      adapterFor("SHOPEE").normalise({ ...ORDER, externalId: "" }),
    ).toThrow(AdapterError);
  });

  it("refuses an order with no lines", () => {
    expect(() => adapterFor("SHOPEE").normalise({ ...ORDER, lines: [] })).toThrow(
      AdapterError,
    );
  });

  it("refuses a zero or negative quantity", () => {
    for (const quantity of ["0", "-1"]) {
      expect(() =>
        adapterFor("SHOPEE").normalise({
          ...ORDER,
          lines: [{ ...ORDER.lines[0], quantity }],
        }),
      ).toThrow(AdapterError);
    }
  });

  it("refuses a negative price", () => {
    expect(() =>
      adapterFor("SHOPEE").normalise({
        ...ORDER,
        lines: [{ ...ORDER.lines[0], unitPrice: "-5" }],
      }),
    ).toThrow(AdapterError);
  });

  it("refuses a field it does not know", () => {
    // Strict: an unrecognised field means the adapter and the marketplace
    // disagree about the payload, and guessing is how money goes missing.
    expect(() =>
      adapterFor("SHOPEE").normalise({ ...ORDER, escrowAmount: "250" }),
    ).toThrow(AdapterError);
  });

  it("names the field that was wrong", () => {
    let message = "";

    try {
      adapterFor("SHOPEE").normalise({ ...ORDER, total: "-1" });
    } catch (error) {
      message = (error as AdapterError).message;
    }

    expect(message).toContain("total");
  });

  it("accepts a line with no SKU", () => {
    // An unmatched line still imports as a custom line — refusing the order
    // would lose a sale the customer has already paid for.
    const order = adapterFor("TIKTOK_SHOP").normalise({
      ...ORDER,
      lines: [{ name: "Custom sticker", quantity: "1", unitPrice: "250" }],
    });

    expect(order.lines[0]?.sku).toBeUndefined();
  });

  it("covers every channel in the schema", () => {
    expect([...INTEGRATION_CHANNELS].sort()).toEqual(
      Object.values(IntegrationChannel).sort(),
    );

    for (const channel of INTEGRATION_CHANNELS) {
      expect(CHANNEL_LABELS[channel]).toBeTruthy();
      expect(adapterFor(channel).channel).toBe(channel);
    }
  });

  it("recognises only known channels", () => {
    expect(isChannel("SHOPEE")).toBe(true);
    expect(isChannel("LAZADA")).toBe(false);
  });

  it("keeps the schema usable directly, for replaying captured payloads", () => {
    expect(normalisedOrderSchema.safeParse(ORDER).success).toBe(true);
  });
});

describe("signature", () => {
  const SECRET = "a-shared-secret";
  const BODY = JSON.stringify(ORDER);

  it("accepts a correct signature", () => {
    expect(verifySignature(SECRET, BODY, sign(SECRET, BODY))).toEqual({
      valid: true,
    });
  });

  it("accepts the `sha256=` prefixed form", () => {
    expect(
      verifySignature(SECRET, BODY, `sha256=${sign(SECRET, BODY)}`),
    ).toEqual({ valid: true });
  });

  it("refuses a signature made with the wrong secret", () => {
    expect(verifySignature(SECRET, BODY, sign("wrong", BODY))).toEqual({
      valid: false,
      reason: "MISMATCH",
    });
  });

  it("refuses when the body has been altered", () => {
    const signature = sign(SECRET, BODY);
    const tampered = BODY.replace('"250"', '"25"');

    expect(verifySignature(SECRET, tampered, signature)).toEqual({
      valid: false,
      reason: "MISMATCH",
    });
  });

  it("refuses a missing signature", () => {
    expect(verifySignature(SECRET, BODY, null).valid).toBe(false);
    expect(verifySignature(SECRET, BODY, "   ")).toEqual({
      valid: false,
      reason: "MISSING",
    });
  });

  it("refuses everything when no secret is configured", () => {
    // An unverifiable payload is refused rather than trusted — this is the
    // state every channel is in until credentials are recorded.
    expect(verifySignature(null, BODY, sign(SECRET, BODY))).toEqual({
      valid: false,
      reason: "NOT_CONFIGURED",
    });
    expect(verifySignature("", BODY, "anything")).toEqual({
      valid: false,
      reason: "NOT_CONFIGURED",
    });
  });

  it("refuses a signature of the wrong length without throwing", () => {
    // `timingSafeEqual` throws on a length mismatch, which would itself leak.
    expect(verifySignature(SECRET, BODY, "abc")).toEqual({
      valid: false,
      reason: "MISMATCH",
    });
  });

  it("is stable for the same input", () => {
    expect(sign(SECRET, BODY)).toBe(sign(SECRET, BODY));
  });
});
