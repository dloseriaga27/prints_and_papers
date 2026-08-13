import { Suspense } from "react";
import type { Metadata } from "next";
import { Printer } from "lucide-react";

import { LoginForm } from "./login-form";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Sign in",
};

/**
 * Reading `searchParams` is a dynamic operation, so with Cache Components it
 * must sit inside a Suspense boundary — otherwise the build fails. Keeping it
 * in its own component lets the surrounding card prerender as a static shell.
 */
async function LoginFormSection({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const params = await searchParams;
  const callbackUrl =
    typeof params.callbackUrl === "string" ? params.callbackUrl : undefined;

  return <LoginForm callbackUrl={callbackUrl} />;
}

function LoginFormFallback() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-9 w-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-9 w-full" />
      </div>
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Card>
      <CardHeader className="space-y-1">
        <div
          className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground"
          aria-hidden="true"
        >
          <Printer className="size-5" />
        </div>
        {/* A real <h1>: shadcn's CardTitle renders a plain div, which would
            otherwise leave this page with no heading for screen readers. */}
        <CardTitle className="text-xl">
          <h1>Prints and Papers</h1>
        </CardTitle>
        <CardDescription>
          Sign in to access the management system.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<LoginFormFallback />}>
          <LoginFormSection searchParams={props.searchParams} />
        </Suspense>
      </CardContent>
    </Card>
  );
}
