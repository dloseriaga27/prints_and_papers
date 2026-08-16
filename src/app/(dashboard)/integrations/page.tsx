import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Info, Plug } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { hasPermission, requirePermission } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/prisma";
import { CHANNEL_LABELS, INTEGRATION_CHANNELS } from "@/lib/integrations/adapter";
import { cn } from "@/lib/utils";

import { AccountForm, ExternalOrderActions, ImportForm } from "./integration-forms";

export const metadata: Metadata = {
  title: "Integrations",
};

const STATUS_TONE: Record<string, string> = {
  IMPORTED: "text-success",
  FAILED: "text-destructive",
  RECEIVED: "text-ink-yellow",
  IGNORED: "text-muted-foreground",
};

async function Integrations() {
  await requirePermission("integrations.view");

  const canManage = await hasPermission("integrations.manage");

  const [accounts, externals] = await Promise.all([
    prisma.integrationAccount.findMany({
      // The secret is never selected — only whether one exists.
      select: {
        channel: true,
        shopReference: true,
        isEnabled: true,
        connectedAt: true,
        webhookSecret: true,
      },
    }),
    prisma.externalOrder.findMany({
      orderBy: { receivedAt: "desc" },
      take: 100,
      select: {
        id: true,
        channel: true,
        externalId: true,
        status: true,
        error: true,
        receivedAt: true,
        order: { select: { id: true, orderNumber: true, total: true } },
      },
    }),
  ]);

  const byChannel = new Map(accounts.map((account) => [account.channel, account]));
  const connected = accounts.filter((account) => account.isEnabled).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Integrations</h1>
        <p className="text-sm text-muted-foreground">
          {connected === 0
            ? "No channel is connected"
            : `${connected} channel${connected === 1 ? "" : "s"} connected`}
        </p>
      </div>

      {/*
        Said plainly. The pipeline is built and tested; the connection is not,
        because it needs partner credentials this business has never been given.
        Implying otherwise would be the same mistake as claiming BIR filing.
      */}
      <Alert role="status" className="border-warning/40 bg-warning-soft">
        <Info aria-hidden="true" />
        <AlertDescription>
          <span className="font-medium">
            Nothing here talks to Shopee or TikTok Shop yet.
          </span>{" "}
          Connecting a channel needs partner credentials from the marketplace.
          Until then the endpoint refuses everything, and orders can be brought
          in by hand below — through exactly the same path a webhook would take.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        {INTEGRATION_CHANNELS.map((channel) => {
          const account = byChannel.get(channel);

          return (
            <Card key={channel}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {CHANNEL_LABELS[channel]}
                  <Badge
                    variant={account?.isEnabled === true ? "default" : "outline"}
                  >
                    {account?.isEnabled === true ? "Enabled" : "Not connected"}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  Webhook endpoint{" "}
                  <span className="font-mono text-xs">
                    /api/integrations/{channel}/webhook
                  </span>
                </CardDescription>
              </CardHeader>
              <CardContent>
                {canManage ? (
                  <AccountForm
                    channel={channel}
                    label={CHANNEL_LABELS[channel]}
                    shopReference={account?.shopReference ?? ""}
                    isEnabled={account?.isEnabled ?? false}
                    hasSecret={
                      account?.webhookSecret !== null &&
                      account?.webhookSecret !== undefined
                    }
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    You do not have permission to configure integrations.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Import an order by hand</CardTitle>
            <CardDescription>
              Same adapter, same idempotency check, same transaction as a
              webhook. Importing the same order id twice creates one order.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ImportForm
              channels={INTEGRATION_CHANNELS.map((channel) => ({
                value: channel,
                label: CHANNEL_LABELS[channel],
              }))}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Received orders</CardTitle>
          <CardDescription>
            What arrived, and what became of it. Payloads are kept whether or not
            they imported, so a disagreement with a payout report can be settled
            against what actually arrived.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {externals.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Plug className="size-8 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="font-medium">Nothing received yet</p>
                <p className="text-sm text-muted-foreground">
                  Orders arriving from a connected channel — or imported by hand
                  — appear here.
                </p>
              </div>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Received</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Marketplace id</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Order</TableHead>
                  {canManage ? <TableHead className="w-40" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {externals.map((external) => (
                  <TableRow key={external.id}>
                    <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                      {external.receivedAt
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ")}
                    </TableCell>
                    <TableCell className="text-sm">
                      {CHANNEL_LABELS[external.channel]}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {external.externalId}
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "text-sm font-medium",
                          STATUS_TONE[external.status],
                        )}
                      >
                        {external.status}
                      </span>
                      {external.error === null ? null : (
                        <span className="block max-w-72 text-xs text-muted-foreground">
                          {external.error}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {external.order === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Link
                          href={`/orders/${external.order.id}`}
                          className="font-mono text-xs hover:underline"
                        >
                          {external.order.orderNumber}
                        </Link>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell>
                        <ExternalOrderActions
                          externalOrderId={external.id}
                          canRetry={
                            external.status === "FAILED" ||
                            external.status === "RECEIVED"
                          }
                        />
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function IntegrationsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-96" />
        </div>
      }
    >
      <Integrations />
    </Suspense>
  );
}
