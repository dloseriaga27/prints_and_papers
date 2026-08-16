import "server-only";

import NextAuth, { CredentialsSignin, type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
// This import must stay: `declare module "next-auth/jwt"` below fails with
// TS2664 ("Invalid module name in augmentation") unless the module is actually
// imported here, which silently degrades every token field to `unknown`.
import type { JWT } from "next-auth/jwt";
import { z } from "zod";

import { verifyPassword } from "@/lib/auth/password";
import {
  checkSignInThrottle,
  recordSignInFailure,
  recordSignInSuccess,
} from "@/lib/auth/sign-in-audit";
import { prisma } from "@/lib/db/prisma";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
  }
}

export type { JWT };

/**
 * Deliberately generic. The `code` ends up in the browser URL, so it must never
 * reveal whether the email existed, whether the password was wrong, or whether
 * the account is suspended.
 */
class InvalidLoginError extends CredentialsSignin {
  override code = "invalid_credentials";
}

/**
 * Too many failures against this address.
 *
 * A distinct code, and deliberately so: telling someone they are locked out
 * reveals nothing an attacker did not already know — they typed the address —
 * while leaving a legitimate user who mistyped their password four times
 * staring at "invalid credentials" is how support tickets are made.
 */
class TooManyAttemptsError extends CredentialsSignin {
  override code = "too_many_attempts";
}

const signInSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(200),
});

/**
 * A real bcrypt hash (cost 12) of a random value nobody knows. Used to keep the
 * "no such user" path's timing indistinguishable from a wrong-password attempt.
 *
 * It must be a *valid* hash: an invalid one would make bcrypt throw, return
 * early, and reintroduce exactly the timing signal this exists to remove.
 */
const DUMMY_HASH =
  "$2b$12$R9BWfX7D/X3wKquRcw4Mmel2wzmoRiizQtTNzp5S1ZJFzevGpmgYC";

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Non-negotiable: the Credentials provider cannot use database sessions.
  // Auth.js asserts this at runtime, and adding an adapter would silently flip
  // the default strategy to "database" and break login.
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  pages: { signIn: "/login", error: "/login" },
  // Required behind Docker/a reverse proxy in production, where Auth.js cannot
  // otherwise decide the host is trustworthy.
  trustHost: true,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        const parsed = signInSchema.safeParse(credentials);

        if (!parsed.success) {
          throw new InvalidLoginError();
        }

        // Checked before the password is even looked at, so a locked-out
        // identity costs an attacker a cheap read rather than a bcrypt compare.
        const throttle = await checkSignInThrottle(parsed.data.email);

        if (!throttle.allowed) {
          await recordSignInFailure(parsed.data.email, "THROTTLED");

          throw new TooManyAttemptsError();
        }

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email },
          select: {
            id: true,
            email: true,
            name: true,
            passwordHash: true,
            status: true,
          },
        });

        // Always compare, even with no user, so response time does not leak
        // which email addresses are registered.
        const passwordMatches = await verifyPassword(
          parsed.data.password,
          user?.passwordHash ?? DUMMY_HASH,
        );

        if (!user || !passwordMatches || user.status !== "ACTIVE") {
          // The reason is recorded for whoever reads the log; the browser is
          // told only that the credentials were invalid.
          await recordSignInFailure(
            parsed.data.email,
            !user
              ? "NO_SUCH_USER"
              : !passwordMatches
                ? "WRONG_PASSWORD"
                : "INACTIVE",
          );

          throw new InvalidLoginError();
        }

        await prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });

        await recordSignInSuccess(parsed.data.email, user.id);

        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  callbacks: {
    // Consumed only by proxy.ts. This is an optimistic cookie check, NOT the
    // authorization decision — that lives in the Data Access Layer.
    authorized: ({ auth: session }) => Boolean(session?.user),

    jwt: ({ token, user }) => {
      if (user?.id) {
        token.userId = user.id;
      }
      return token;
    },

    session: ({ session, token }) => {
      session.user.id = token.userId;
      return session;
    },
  },
});
