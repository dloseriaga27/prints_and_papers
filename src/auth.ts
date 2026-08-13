import "server-only";

import NextAuth, { CredentialsSignin, type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
// This import must stay: `declare module "next-auth/jwt"` below fails with
// TS2664 ("Invalid module name in augmentation") unless the module is actually
// imported here, which silently degrades every token field to `unknown`.
import type { JWT } from "next-auth/jwt";
import { z } from "zod";

import { verifyPassword } from "@/lib/auth/password";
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
          throw new InvalidLoginError();
        }

        await prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });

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
