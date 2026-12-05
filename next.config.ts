import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // כל המסכים אישיים ותלויי-משתמש, לכן אין צורך ב-Cache Components כרגע.
  experimental: {
    serverActions: {
      // העלאת תמונת פרופיל עד 10MB (כלל "תמונות" בסעיף 6)
      bodySizeLimit: "11mb",
    },
  },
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
