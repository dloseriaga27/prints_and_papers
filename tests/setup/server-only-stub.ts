/**
 * Stub for the `server-only` marker package.
 *
 * The real package resolves to a module that throws unless the `react-server`
 * export condition is active. Vitest runs plain Node, so any test that imports
 * a `server-only` module (e.g. the Prisma client or env loader in integration
 * tests) would crash on import. Vitest aliases `server-only` to this no-op.
 *
 * This only affects tests — the real marker still guards the Next.js build.
 */
export {};
