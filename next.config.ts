import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components enables Partial Prerendering as the default App Router
  // behaviour. Consequences we must respect everywhere (see CLAUDE.md):
  //   - every uncached read (DB query, cookies(), headers()) belongs inside a
  //     <Suspense> boundary, or the build fails
  //   - `dynamic`, `revalidate` and `fetchCache` route segment exports are gone
  //   - sync IO during prerender (new Date(), Math.random(), crypto.randomUUID())
  //     is a build error; guard with `await connection()` inside a boundary
  //   - Node.js runtime only; the edge runtime is unsupported
  cacheComponents: true,

  // Prisma 7's client loads a ~5MB WASM query compiler via dynamic import into
  // node_modules. Turbopack (the default bundler for dev AND build in Next 16)
  // cannot resolve those, so the runtime packages must stay external. The
  // generated client under src/generated stays bundled — only these are external.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],

  typescript: {
    // Never ship a build that does not typecheck.
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
