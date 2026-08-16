import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth/dal";
import { listRoles } from "@/lib/users/queries";

import { createUserAction } from "../actions";
import { UserForm } from "../user-form";

export const metadata: Metadata = {
  title: "Add user",
};

async function NewUser() {
  await requirePermission("users.manage");

  const roles = await listRoles();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/users"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Users
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Add user</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account details</CardTitle>
          <CardDescription>
            The password is hashed with bcrypt before it is stored and is never
            recoverable — only replaceable.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <UserForm
            action={createUserAction}
            values={{ name: "", email: "", status: "ACTIVE", roleIds: [] }}
            roles={roles.map((role) => ({
              id: role.id,
              name: role.name,
              description: role.description,
              permissionCount: role._count.permissions,
            }))}
            submitLabel="Add user"
            cancelHref="/users"
            includePassword
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function NewUserPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewUser />
    </Suspense>
  );
}
