import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/logo";
import { GroupImage } from "@/components/group-image";
import { JoinButton } from "./join-button";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Preview = { group_id: number; name: string; image_url: string | null; member_count: number; is_member: boolean };

/** F8: what someone sees when they open a group's join link */
export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const supabase = await createClient();

  const { data: rows } = UUID.test(token)
    ? await supabase.rpc("group_invite_preview", { p_token: token })
    : { data: null };
  const group = (rows as Preview[] | null)?.[0];

  const { data: auth } = await supabase.auth.getUser();
  const loggedIn = Boolean(auth.user);
  const here = `/join/${token}`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-7 flex justify-center">
        <Logo width={220} />
      </div>
      <div className="sq-card flex flex-col items-center gap-4 p-6 text-center">
        {!group ? (
          <>
            <h1 className="sq-section">This join link doesn&apos;t work</h1>
            <p className="text-muted">It may have been reset. Ask the group admin for a new one.</p>
            <Link href={loggedIn ? "/groups" : "/signup"} className="sq-btn sq-btn--primary">
              {loggedIn ? "Go to your groups" : "Join the squad"}
            </Link>
          </>
        ) : (
          <>
            <GroupImage group={group} size={84} />
            <p className="sq-muted">
              {group.member_count} {Number(group.member_count) === 1 ? "member" : "members"}
            </p>
            {group.is_member ? (
              <>
                <h1 className="sq-title">You&apos;re already in {group.name}</h1>
                <Link href={`/groups/${group.group_id}`} className="sq-btn sq-btn--primary">
                  Open the group
                </Link>
              </>
            ) : (
              <>
                <h1 className="sq-title">You&apos;re invited to {group.name}</h1>
                <p className="text-muted">Mark when you&apos;re free, see when everyone is. No more WhatsApp threads.</p>
                {loggedIn ? (
                  <JoinButton token={token} />
                ) : (
                  <>
                    <Link href={`/signup?next=${encodeURIComponent(here)}`} className="sq-btn sq-btn--primary">
                      Sign up to join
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
