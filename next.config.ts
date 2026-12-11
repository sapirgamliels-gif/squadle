import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The local demo recording (demo/run.sh) builds into its own folder, so it never replaces the usual build
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // כל המסכים אישיים ותלויי-משתמש, לכן אין צורך ב-Cache Components כרגע.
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
