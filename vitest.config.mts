import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The real `server-only` package throws outside a React Server Component.
const serverOnlyStub = fileURLToPath(
  new URL("./tests/setup/server-only-stub.ts", import.meta.url),
);

/**
 * Two projects, because this codebase has two very different kinds of test:
 *
 *  - `unit` runs in Node. This is where the business-critical suites live
 *    (pricing engine, inventory ledger, tax, order transitions, report
 *    aggregation). No DOM, no React — just server logic and Decimal maths.
 *  - `ui` runs in jsdom for React component tests.
 *
 * Playwright owns `e2e/`, so it is excluded from both.
 *
 * `.mts` because this file uses ESM syntax and package.json is not
 * `type: module` (Next.js owns that decision).
 */
export default defineConfig({
  test: {
    projects: [
      {
        // Vite 8 resolves the `@/*` alias from tsconfig natively — no
        // vite-tsconfig-paths plugin needed.
        resolve: {
          tsconfigPaths: true,
          alias: { "server-only": serverOnlyStub },
        },
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts"],
          exclude: ["e2e/**", "node_modules/**", ".next/**"],
        },
      },
      {
        plugins: [react()],
        resolve: {
          tsconfigPaths: true,
          alias: { "server-only": serverOnlyStub },
        },
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["src/**/*.test.tsx", "tests/ui/**/*.test.tsx"],
          exclude: ["e2e/**", "node_modules/**", ".next/**"],
          setupFiles: ["./tests/setup/vitest.setup.ts"],
        },
      },
    ],
  },
});
