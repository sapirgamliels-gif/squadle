// Prints the environment that points the Next.js app at the LOCAL mock (never at a real project)
import { ANON_KEY, SERVICE_KEY, MOCK_URL } from "./mock-supabase/keys.mjs";
const env = {
  NEXT_PUBLIC_SUPABASE_URL: MOCK_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
};
for (const [k, v] of Object.entries(env)) console.log(`export ${k}=${v}`);
