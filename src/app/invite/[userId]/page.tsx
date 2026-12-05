import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/logo";
import { Avatar } from "@/components/avatar";
import { AddInviterButton } from "./add-inviter-button";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Relation = "none" | "friends" | "sent" | "received";

/** F6: what someone sees when they open a friend's invite link */
export default async function InvitePage({ params }: PageProps<"/invite/[userId]">) {
  const { userId } = await params;
  const supabase = await createClient();

  const { data: rows } = UUID.test(userId)
    ? await supabase.rpc("invite_preview", { p_user_id: userId })
    : { data: null };
  const inviter = (rows as { user_id: string; first_name: string; avatar_url: string | null }[] | null)?.[0];

  const { data: auth } = await supabase.auth.getUser();
  const me = auth.user?.id;

  let relation: Relation = "none";
  if (me && inviter && me !== inviter.user_id) {
    const { data: f } = await supabase
      .from("friendships")
      .select("requester_id, status")
      .or(`requester_id.eq.${inviter.user_id},addressee_id.eq.${inviter.user_id}`)
      .maybeSingle();
    if (f?.status === "accepted") relation = "friends";
    else if (f && f.requester_id === me) relation = "sent";
    else if (f?.status === "pending") relation = "received";
  }

  const here = `/invite/${userId}`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-7 flex justify-center">
        <Logo width={220} />
      </div>
      <div className="sq-card flex flex-col items-center gap-4 p-6 text-center">
        {!inviter ? (
          <>
            <h1 className="sq-section">This invite link doesn&apos;t work</h1>
            <p className="text-muted">Ask your friend to send it again.</p>
            <Link href={me ? "/" : "/signup"} className="sq-btn sq-btn--primary">
              {me ? "Go home" : "Join the squad"}
            </Link>
          </>
        ) : (
          <>
            <Avatar user={inviter} size={84} />
            {me === inviter.user_id ? (
              <>
                <h1 className="sq-section">That&apos;s your own invite link</h1>
                <p className="text-muted">Send it to friends so they can add you.</p>
                <Link href="/friends" className="sq-btn sq-btn--primary">
                  Back to friends
                </Link>
              </>
            ) : (
              <>
                <h1 className="sq-title">{inviter.first_name} wants you in the squad</h1>
                <p className="text-muted">Mark when you&apos;re free, see when everyone is. No more WhatsApp threads.</p>
                {me ? (
                  <AddInviterButton userId={inviter.user_id} name={inviter.first_name} relation={relation} />
                ) : (
                  <>
                    <Link href={`/signup?next=${encodeURIComponent(here)}`} className="sq-btn sq-btn--primary">
                      Join the squad
                    </Link>
                    <p className="text-[15px]">
                      Already in?{" "}
                      <Link href={`/login?next=${encodeURIComponent(here)}`} className="font-bold text-blue hover:underline">
                        Log in
                      </Link>
                    </p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
