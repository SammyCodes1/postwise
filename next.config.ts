import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Auth-heavy app: every dashboard page reads cookies, so we keep the
  // classic dynamic rendering model (no Cache Components) for now.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["unpdf"],
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
