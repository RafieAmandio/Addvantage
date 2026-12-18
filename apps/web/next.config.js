const path = require("path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Workspace packages ship raw TypeScript source (no compiled dist/), so
  // Next has to transpile them itself. Without this, Vercel builds fail at
  // the first `import { ... } from "@tradevantage/shared"` with a SWC parse
  // error on the .ts source.
  transpilePackages: ["@tradevantage/shared", "@tradevantage/db"],
  // Tell Next the real workspace root so its file-trace collection doesn't
  // stop at apps/web and miss hoisted pnpm deps.
  output: "standalone",
  poweredByHeader: false,
  // Brand art and the recap's assets never change under the same name.
  async headers() {
    const day = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      { source: "/brand/:path*", headers: day },
      { source: "/recap-2026/:path*", headers: day },
      { source: "/consensus/:path*", headers: day },
    ];
  },
  experimental: {
    outputFileTracingRoot: path.join(__dirname, "../../"),
  },
};

module.exports = nextConfig;
