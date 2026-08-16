import { Suspense } from "react";
import type { Metadata } from "next";

import { LoginForm } from "./login-form";

import { LogoMark } from "@/components/brand/logo";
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
    <div className="rounded-card border bg-card p-7 shadow-sm sm:p-8">
      <div>
        <div className="flex items-center gap-3">
          <LogoMark className="size-12" />
          <div className="leading-tight">
            <p className="font-semibold tracking-tight">Prints and Papers</p>
            <p className="text-xs text-muted-foreground">P&amp;P by K</p>
          </div>
        </div>

        <h1 className="mt-6 text-[1.65rem] leading-tight font-bold tracking-tight">
          Welcome back
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to continue to the management system.
        </p>
      </div>

      <div className="mt-7">
        <Suspense fallback={<LoginFormFallback />}>
          <LoginFormSection searchParams={props.searchParams} />
        </Suspense>
      </div>

      <p className="mt-7 border-t pt-5 text-xs leading-relaxed text-muted-foreground">
        No self-service password reset yet — ask an administrator to restore your
        access.
      </p>
    </div>
  );
}
