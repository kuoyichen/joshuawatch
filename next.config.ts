import type { NextConfig } from "next";

// 只有 GitHub Pages 備用版會設定（見 scripts/build-pages.sh）；Vercel 照常建置
const pagesBasePath = process.env.PAGES_BASE_PATH;

const nextConfig: NextConfig = {
  ...(pagesBasePath && { output: "export", basePath: pagesBasePath, trailingSlash: true }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
