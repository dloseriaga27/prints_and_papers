import { after } from "next/server";

import { recordAuditEvent } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { AdapterError, isChannel } from "@/lib/integrations/adapter";
import { IngestError, ingestExternalOrder } from "@/lib/integrations/ingest";
import { verifySignature } from "@/lib/integrations/signature";

/**
 * Marketplace webhook receiver.
 *
 * A Route Handler rather than a Server Action, because this is
 * machine-to-machine: there is no session, no CSRF token and no user — the
 * signature is the whole of the authentication.
 *
 * **Nothing here is reachable by a real marketplace yet.** No partner
 * credentials exist for this business, so no channel is enabled and every
 * request is refused. The endpoint is built now so that connecting one later is
 * a matter of pasting a secret rather than writing the half of the system that
 * has to be right.
 */

const SIGNATURE_HEADERS = [
  "x-signature",
  "x-shopee-signature",
  "x-tts-signature",
  "authorization",
] as const;

/** Deliberately terse. A prober learns nothing from these. */
function refuse(status: number, message: string): Response {
  return Response.json({ error: message }, { status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ channel: string }> },
): Promise<Response> {
  const { channel: raw } = await context.params;

  if (!isChannel(raw)) {
    return refuse(404, "Unknown channel.");
  }

  const channel = raw;

  // The *raw* body, never a re-serialised object: the signature is over the
  // bytes that were sent, and `JSON.parse`/`stringify` reorders keys.
  const rawBody = await request.text();

  const account = await prisma.integrationAccount.findUnique({
    where: { channel },
    select: { isEnabled: true, webhookSecret: true },
  });

  const provided =
    SIGNATURE_HEADERS.map((header) => request.headers.get(header)).find(
      (value): value is string => value !== null && value !== "",
    ) ?? null;

  const signature = verifySignature(
    account?.webhookSecret ?? null,
    rawBody,
    provided,
  );

  if (!signature.valid) {
    // Logged after the response, so a prober cannot measure the write — and
    // recorded at all because a stream of bad signatures is worth seeing.
    after(async () => {
      await recordAuditEvent({
        action: "INTEGRATION_EVENT",
        entityType: "Webhook",
        entityId: channel,
        newValues: { rejected: signature.reason },
      });
    });

    return refuse(401, "Invalid signature.");
  }

  if (account === null || !account.isEnabled) {
    return refuse(403, "Channel disabled.");
  }

  let payload: unknown;

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return refuse(400, "Body is not JSON.");
  }

  try {
    const result = await ingestExternalOrder(channel, payload, null);

    // 200 either way: a marketplace that gets an error for a duplicate will
    // keep retrying it forever, and the duplicate is precisely the case this
    // endpoint is built to absorb.
    return Response.json(
      {
        received: true,
        duplicate: result.duplicate,
        orderNumber: result.orderNumber,
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof AdapterError) {
      // The payload is malformed — retrying it will not help, so say so
      // definitively rather than inviting an endless redelivery loop.
      return refuse(422, error.message);
    }

    if (error instanceof IngestError) {
      return refuse(409, error.message);
    }

    // Anything else may be transient. A 500 tells the marketplace to retry,
    // and the external order is already stored as FAILED for the shop to see.
    throw error;
  }
}
