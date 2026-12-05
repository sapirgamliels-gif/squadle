import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

/** Shown instead of a crash when the deployment is missing its Supabase settings */
export default function SetupPage() {
  if (SUPABASE_URL && SUPABASE_KEY) redirect("/homepage");

  const missing = [
    !SUPABASE_URL && "NEXT_PUBLIC_SUPABASE_URL",
    !SUPABASE_KEY && "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  ].filter(Boolean) as string[];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-7 flex justify-center">
        <Logo width={200} />
      </div>
      <div className="sq-card space-y-4 p-6">
        <h1 className="sq-section">Almost ready</h1>
        <p>Squadle isn&apos;t connected to its database yet. These settings are missing:</p>
        <ul className="space-y-2">
          {missing.map((name) => (
            <li key={name} className="sq-card sq-card--soft font-mono text-[14px] break-all">
              {name}
            </li>
          ))}
        </ul>
        <p className="sq-muted">
          Add them in Vercel → Settings → Environment Variables (for all environments), then redeploy.
        </p>
      </div>
    </main>
  );
}
