import { NextResponse } from "next/server";

import { auth } from "@/auth";

/**
 * Next 16 renamed `middleware.ts` to `proxy.ts`, and the export must be named
 * `proxy` (or be the default) — the v5 docs' `export { auth as middleware }`
 * throws `ProxyMissingExportError` here.
 *
 * This is an OPTIMISTIC check only: it reads the session cookie to bounce
 * signed-out visitors to the login page, and never touches the database. Real
 * authorization happens in the Data Access Layer, and must be re-verified
 * inside every Server Action and Route Handler — Server Actions POST to the
 * page they live on, so a matcher exclusion would silently skip them.
 */
export const proxy = auth((request) => {
  const { pathname } = request.nextUrl;
  const isSignedIn = Boolean(request.auth?.user);

  const isLoginPage = pathname === "/login";

  /*
    Machine-to-machine endpoints authenticate with a signature, not a session.
    Redirecting one to the login page does not merely fail — a 307 preserves the
    method, so a marketplace's POST arrives at /login and comes back 405, which
    reads like a broken endpoint rather than a rejected request. The handler
    does its own verification and refuses everything unverified.
  */
  if (pathname.startsWith("/api/integrations/")) {
    return NextResponse.next();
  }

  if (!isSignedIn && !isLoginPage) {
    const loginUrl = new URL("/login", request.nextUrl.origin);

    // Preserve where they were heading so login can return them there.
    if (pathname !== "/") {
      loginUrl.searchParams.set("callbackUrl", pathname);
    }

    return NextResponse.redirect(loginUrl);
  }

  if (isSignedIn && isLoginPage) {
    return NextResponse.redirect(new URL("/dashboard", request.nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  // Run on everything except Next internals, the auth endpoints themselves and
  // static assets.
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.\\w+$).*)"],
};
