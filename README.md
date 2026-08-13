# Prints and Papers — Business Management System

Operational source of truth for a Philippine printing business: POS, orders,
production, inventory, purchasing, invoicing, payments, expenses, financial
reporting and BIR-ready records.

Currency is **PHP**. All money is handled with Decimal arithmetic — never
JavaScript floats.

## Stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16.3 (App Router, Turbopack, Cache Components/PPR enabled) |
| UI | React 19.2, Tailwind CSS 4, shadcn/ui, Lucide |
| Language | TypeScript 5.9 (strict + `noUncheckedIndexedAccess`) |
| Database | PostgreSQL 17 (Docker for local dev) |
| ORM | Prisma 7.9 with the `@prisma/adapter-pg` driver adapter |
| Auth | Auth.js v5 (`next-auth@beta`) + Prisma adapter |
| Validation | Zod 4 + React Hook Form |
| Tables / charts | TanStack Table, Recharts |
| Tests | Vitest 4 (unit + jsdom), Playwright 1.62 (E2E) |
| Package manager | pnpm 11 |

## Prerequisites

- Node.js 20.19+ / 22.12+ / 24+ (developed on 26.5)
- pnpm 11 (`npm install -g pnpm`)
- Docker Desktop (for local PostgreSQL)
- Git

## Getting started

```bash
pnpm install                 # also runs `prisma generate` via postinstall
cp .env.example .env         # then fill in the blanks (see below)
pnpm db:up                   # start PostgreSQL in Docker
pnpm db:migrate              # apply migrations
pnpm db:seed                 # roles, permissions and an admin user
pnpm dev                     # http://localhost:3000
```

The seed prints the administrator credentials on first run
(`admin@printsandpapers.local` / `ChangeMe!2026` unless overridden with
`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`). **Change the password.** The seed
refuses to run with `NODE_ENV=production`.

`.env` needs at minimum:

- `POSTGRES_PASSWORD` — used by `docker-compose.yml`
- `DATABASE_URL` — must match the `POSTGRES_*` values
- `AUTH_SECRET` — generate with `pnpm dlx auth secret`

Environment variables are validated at startup by [`src/lib/env.ts`](src/lib/env.ts);
a missing or malformed value fails fast rather than surfacing mid-transaction.

## Scripts

| Script | Purpose |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm verify` | typecheck → lint → prisma validate → tests |
| `pnpm typecheck` | `next typegen && tsc --noEmit` |
| `pnpm lint` | ESLint (flat config; `next lint` no longer exists) |
| `pnpm test` | Vitest, both projects |
| `pnpm test:unit` / `pnpm test:ui` | Node suite / jsdom suite |
| `pnpm test:e2e` | Playwright |
| `pnpm db:up` / `pnpm db:down` | Start / stop PostgreSQL container |
| `pnpm db:migrate` | `prisma migrate dev` |
| `pnpm db:seed` | Run `prisma/seed.ts` |
| `pnpm db:studio` | Prisma Studio |
| `pnpm db:reset` | Drop and recreate the dev database |

`pnpm typecheck` runs `next typegen` first because Next 16's generated helpers
(`PageProps`, `LayoutProps`, `RouteContext`) do not exist on a cold checkout.

## Documentation

| File | Contents |
| --- | --- |
| [PROJECT_SPEC.md](PROJECT_SPEC.md) | Full functional specification |
| [CLAUDE.md](CLAUDE.md) | Engineering rules and non-negotiables |
| [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) | Phase-by-phase progress |
| [DATABASE.md](DATABASE.md) | The schema as actually implemented |
| [BIR_REQUIREMENTS.md](BIR_REQUIREMENTS.md) | Tax/reporting requirements — unverified until sourced |

## Version-specific gotchas

These bit us during setup and are easy to regress:

- **`proxy.ts`, not `middleware.ts`** — renamed in Next 16; Node runtime only.
- **`params` / `searchParams` are Promises.** Synchronous access was removed.
- **Cache Components is ON.** Every uncached read (DB query, `cookies()`,
  `headers()`) must sit inside a `<Suspense>` boundary or the build fails.
  `dynamic`, `revalidate` and `fetchCache` route exports are unavailable.
  `new Date()` / `Math.random()` during prerender are build errors — guard with
  `await connection()`.
- **`revalidateTag(tag, profile)`** takes a required second argument. Prefer
  `updateTag()` inside Server Actions for read-your-own-writes.
- **`error.tsx` uses `retry`**, not `reset` (stable in 16.3).
- **Prisma 7**: `PrismaClient` is imported from `@/generated/prisma/client`, not
  `@prisma/client`. A driver adapter is mandatory. The datasource URL lives in
  `prisma.config.ts`, and the Prisma CLI does not auto-load `.env`.
- **Authorization belongs next to the data**, not in layouts — layouts do not
  re-render on navigation and do not stop child segments from rendering.
- **Auth.js Credentials requires JWT sessions.** Adding a database adapter
  silently flips the strategy to `database` and breaks login. Do not reintroduce
  `@auth/prisma-adapter`.
- **`proxy.ts` must export `proxy`** (or a default). Auth.js's documented
  `export { auth as middleware }` throws `ProxyMissingExportError` on Next 16.
- **Rethrow non-`AuthError`s** in the login action's catch block. `signIn()`
  finishes by calling `redirect()`, which works by throwing — swallowing it
  makes a successful login silently do nothing.

## Security

Never commit `.env`. Secrets are read only through `src/lib/env.ts`.
Authorization is enforced server-side and re-verified inside every Server
Action and Route Handler — a page-level check does not extend to them.
