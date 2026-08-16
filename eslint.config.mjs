import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Prisma client — machine-written, ships with @ts-nocheck.
    "src/generated/**",
  ]),
  {
    rules: {
      // Server actions have a fixed `(previousState, formData)` signature that
      // `useActionState` supplies, so an action that needs neither still has to
      // declare both. The codebase already marks those `_previousState` /
      // `_formData`; this makes the leading underscore mean what it looks like.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
]);

export default eslintConfig;
