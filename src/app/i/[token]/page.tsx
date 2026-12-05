import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/logo";
import { createClient } from "@/lib/supabase/server";

type Preview = { first_name: string; avatar_url: string | null; plan_titles: string[] };

/** DECISIONS: a personal invitation link, shared from the phone's share sheet */
export default async function InvitePage({ params }: PageProps<"/i/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data: claims }, { data }] = await Promise.all([
    supabase.auth.getClaims(),
    /^[0-9a-f]{32}$/.test(token) ? supabase.rpc("invitation_preview", { p_token: token }) : { data: null },
  ]);
  const invite = (data as Preview[] | null)?.[0];
  const signedIn = !!claims?.claims;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-7 flex justify-center">
        <Logo width={240} />
      </div>
      <div className="sq-card space-y-5 p-6 text-center">
        {signedIn ? (
          <>
            <h1 className="sq-section">You&apos;re already on Squadle</h1>
            <p className="text-muted">This link is for someone new. Head to your calendar instead.</p>
            <Link href="/homepage" className="sq-btn sq-btn--primary">
              Go to my calendar
            </Link>
          </>
        ) : invite ? (
          <>
            <div className="flex justify-center">
              <Avatar user={{ user_id: token, first_name: invite.first_name, avatar_url: invite.avatar_url }} size={72} />
            </div>
            <h1 className="sq-section">{invite.first_name} invited you to Squadle</h1>
            <p className="text-muted">
              {invite.plan_titles.length > 0
                ? `…and to ${invite.plan_titles.map((t) => `"${t}"`).join(", ")}. `
                : ""}
              Squadle is where friends share when they&apos;re free and make plans, without the endless group chat.
            </p>
            <Link href={`/register?invite=${token}`} className="sq-btn sq-btn--primary">
              Join Squadle
            </Link>
            <p className="text-[15px]">
              Already have an account?{" "}
              <Link href="/login" className="font-bold text-blue hover:underline">
                Log in
              </Link>
            </p>
          </>
        ) : (
          <>
            <h1 className="sq-section">This invite has expired</h1>
            <p className="text-muted">Invitation links work once, for 30 days. You can still join and add your friends by phone.</p>
            <Link href="/register" className="sq-btn sq-btn--primary">
              Join Squadle
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
