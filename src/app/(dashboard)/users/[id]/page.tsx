import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, requirePermission } from "@/lib/auth/dal";
import { getUser, listRoles } from "@/lib/users/queries";

import { updateUserAction } from "../actions";
import { UserForm } from "../user-form";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = {
  title: "Edit user",
};

async function EditUser({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("users.manage");

  const { id } = await params;
  const [user, roles, actor] = await Promise.all([
    getUser(id),
    listRoles(),
    getCurrentUser(),
  ]);

  if (user === null) {
    notFound();
  }

  const isSelf = actor?.id === user.id;

  // Bound on the server, so the form cannot be re-pointed at another account.
  const action = updateUserAction.bind(null, user.id);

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
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{user.name}</h1>
        <p className="text-sm text-muted-foreground">
          {user.email}
          {user.lastLoginAt === null
            ? " · never signed in"
            : ` · last signed in ${user.lastLoginAt.toISOString().slice(0, 16).replace("T", " ")}`}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account</CardTitle>
          {isSelf ? (
            <CardDescription>
              This is your own account. You can change your details and roles,
              but not deactivate yourself — that would need another
              administrator to undo.
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent>
          <UserForm
            action={action}
            values={{
              name: user.name,
              email: user.email,
              status: user.status,
              roleIds: user.roles.map((role) => role.roleId),
            }}
            roles={roles.map((role) => ({
              id: role.id,
              name: role.name,
              description: role.description,
              permissionCount: role._count.permissions,
            }))}
            submitLabel="Save changes"
            cancelHref="/users"
            includePassword={false}
            isSelf={isSelf}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Password</CardTitle>
          <CardDescription>
            Recorded in the audit log as a password change — never the password
            itself.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordForm userId={user.id} />
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <EditUser params={params} />
    </Suspense>
  );
}
