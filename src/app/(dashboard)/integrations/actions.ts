"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit/audit";
import { getCurrentUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import {
  AdapterError,
  CHANNEL_LABELS,
  isChannel,
} from "@/lib/integrations/adapter";
import { IngestError, ingestExternalOrder, retryExternalOrder } from "@/lib/integrations/ingest";

export type IntegrationFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
};

const accountSchema = z.strictObject({
  channel: z.enum(["SHOPEE", "TIKTOK_SHOP"]),
  shopReference: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  webhookSecret: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  isEnabled: z.coerce.boolean<boolean>().default(false),
});

function toFormState(error: unknown): IntegrationFormState | null {
  if (error instanceof AdapterError || error instanceof IngestError) {
    return { error: error.message };
  }

  return null;
}

/**
 * Saves a channel's connection settings.
 *
 * A blank secret leaves the stored one alone rather than clearing it — the form
 * never renders the secret back, so submitting the page again would otherwise
 * silently disconnect the channel.
 */
export async function saveAccountAction(
  _previousState: IntegrationFormState,
  formData: FormData,
): Promise<IntegrationFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("integrations.manage")) {
    return { error: "You do not have permission to configure integrations." };
  }

  const parsed = accountSchema.safeParse({
    channel: formData.get("channel") ?? "",
    shopReference: formData.get("shopReference") ?? "",
    webhookSecret: formData.get("webhookSecret") ?? "",
    isEnabled: formData.get("isEnabled") !== null,
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  const { channel, webhookSecret, shopReference, isEnabled } = parsed.data;

  const existing = await prisma.integrationAccount.findUnique({
    where: { channel },
    select: { webhookSecret: true },
  });

  // Enabling a channel with no secret would accept unverifiable payloads, and
  // the signature is the whole of the authentication on that endpoint.
  if (isEnabled && (webhookSecret ?? existing?.webhookSecret ?? "") === "") {
    return {
      error:
        "A webhook secret is required before a channel can be enabled — without one, nothing arriving at the endpoint can be verified.",
      fieldErrors: { webhookSecret: ["Required to enable this channel."] },
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.integrationAccount.upsert({
      where: { channel },
      update: {
        shopReference: shopReference ?? null,
        isEnabled,
        ...(webhookSecret === undefined ? {} : { webhookSecret }),
        ...(isEnabled && existing === null ? { connectedAt: new Date() } : {}),
      },
      create: {
        channel,
        shopReference: shopReference ?? null,
        isEnabled,
        webhookSecret: webhookSecret ?? null,
        connectedAt: isEnabled ? new Date() : null,
      },
    });

    // The secret is never in the payload — `redactSensitive` would strip it,
    // but it should not reach the writer at all.
    await writeAuditLog(tx, {
      action: "INTEGRATION_EVENT",
      entityType: "IntegrationAccount",
      entityId: channel,
      userId: user.id,
      newValues: {
        channel,
        isEnabled,
        shopReference: shopReference ?? null,
        secretChanged: webhookSecret !== undefined,
      },
    });
  });

  revalidatePath("/integrations");

  const label = CHANNEL_LABELS[channel];

  return {
    success: isEnabled
      ? `${label} is enabled. Point its webhook at /api/integrations/${channel}/webhook.`
      : `${label} saved and left disabled.`,
  };
}

const importSchema = z.strictObject({
  channel: z.enum(["SHOPEE", "TIKTOK_SHOP"]),
  payload: z.string().trim().min(1, "Paste the order payload"),
});

/**
 * Imports one order by hand.
 *
 * The same path a webhook takes — same adapter, same idempotency check, same
 * transaction. It exists because no channel can be connected until this
 * business holds partner credentials, and a shop that sells on Shopee today
 * should not have to wait for that to get its sales into the books.
 */
export async function importOrderAction(
  _previousState: IntegrationFormState,
  formData: FormData,
): Promise<IntegrationFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("integrations.manage")) {
    return { error: "You do not have permission to import orders." };
  }

  const parsed = importSchema.safeParse({
    channel: formData.get("channel") ?? "",
    payload: formData.get("payload") ?? "",
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  let payload: unknown;

  try {
    payload = JSON.parse(parsed.data.payload);
  } catch {
    return {
      error: "That is not valid JSON.",
      fieldErrors: { payload: ["Check the brackets and quotes."] },
    };
  }

  let result;

  try {
    result = await ingestExternalOrder(parsed.data.channel, payload, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/integrations");
  revalidatePath("/orders");

  return {
    success: result.duplicate
      ? `Already imported as ${result.orderNumber}. Nothing was created.`
      : `Imported as ${result.orderNumber}.`,
  };
}

export async function retryImportAction(
  externalOrderId: string,
  _previousState: IntegrationFormState,
  _formData: FormData,
): Promise<IntegrationFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("integrations.manage")) {
    return { error: "You do not have permission to import orders." };
  }

  let result;

  try {
    result = await retryExternalOrder(externalOrderId, user.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/integrations");
  revalidatePath("/orders");

  return { success: `Imported as ${result.orderNumber}.` };
}

/** Marks a payload as deliberately not imported. */
export async function ignoreExternalOrderAction(
  externalOrderId: string,
  _previousState: IntegrationFormState,
  _formData: FormData,
): Promise<IntegrationFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!user.permissions.has("integrations.manage")) {
    return { error: "You do not have permission to change integrations." };
  }

  const external = await prisma.externalOrder.findUnique({
    where: { id: externalOrderId },
    select: { id: true, channel: true, externalId: true, orderId: true },
  });

  if (external === null) {
    return { error: "That external order no longer exists." };
  }

  if (external.orderId !== null) {
    return {
      error:
        "That order has already been imported. Cancel the internal order instead — ignoring it here would hide a sale that exists.",
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.externalOrder.update({
      where: { id: externalOrderId },
      data: { status: "IGNORED", processedAt: new Date() },
    });

    await writeAuditLog(tx, {
      action: "INTEGRATION_EVENT",
      entityType: "ExternalOrder",
      entityId: externalOrderId,
      userId: user.id,
      newValues: {
        ignored: true,
        channel: external.channel,
        externalId: external.externalId,
      },
    });
  });

  revalidatePath("/integrations");

  return { success: "Marked as ignored." };
}

export { isChannel };
