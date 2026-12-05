import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
