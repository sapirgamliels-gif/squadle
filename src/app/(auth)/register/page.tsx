import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { RegisterForm } from "./register-form";

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/homepage";
  const loginHref = next === "/homepage" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
  // Came from an invitation link: say who invited them
  const invite = typeof params.invite === "string" && /^[0-9a-f]{32}$/.test(params.invite) ? params.invite : undefined;
  const inviter = invite
    ? ((await (await createClient()).rpc("invitation_preview", { p_token: invite })).data?.[0] as
        | { first_name: string }
        | undefined)
    : undefined;

  return (
    <div className="sq-card space-y-5 p-6">
      <h1 className="sq-section">Join the squad</h1>
      {inviter && (
        <p className="rounded-2xl bg-lavender px-4 py-3">
          Sign up with the phone number {inviter.first_name} invited, and you&apos;ll get {inviter.first_name}&apos;s friend
          request right away.
        </p>
      )}
      <RegisterForm next={next} invite={inviter ? invite : undefined} />
      <p className="text-center text-[15px]">
        Already in?{" "}
        <Link href={loginHref} className="font-bold text-blue hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
