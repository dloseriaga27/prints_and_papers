import { Suspense } from "react";
import type { Metadata } from "next";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";

export const metadata: Metadata = {
  title: "Dashboard",
};

/**
 * The authorization gate. It lives in the component that renders the protected
 * content — not in the layout — so it genuinely governs what is produced.
 */
async function DashboardContent() {
  const user = await requirePermission("dashboard.view");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome back, {user.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {user.email}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your access</CardTitle>
            <CardDescription>
              Roles and permissions currently granted to this account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {user.roles.map((role) => (
                <Badge key={role} variant="secondary">
                  {role}
                </Badge>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {user.permissions.size} permission
              {user.permissions.size === 1 ? "" : "s"} across{" "}
              {user.roles.length} role{user.roles.length === 1 ? "" : "s"}.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Coming next</CardTitle>
            <CardDescription>
              KPI cards, sales charts and recent activity arrive with the
              modules that produce them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Sales and order metrics need the orders and POS modules; inventory
              alerts need the inventory ledger. Until those land, this dashboard
              intentionally shows no numbers rather than placeholder figures.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DashboardFallback() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-48" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardContent />
    </Suspense>
  );
}
