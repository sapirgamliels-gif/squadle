import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getFriendships } from "@/lib/friends";
import { getMyGroups } from "@/lib/groups";
import { Logo } from "@/components/logo";
import { ComingSoon } from "@/components/coming-soon";
import { PersonRow } from "@/components/person-row";
import { RequestButtons } from "./friends/request-buttons";

export default async function HomePage() {
  const { supabase, user, profile } = await requireUser();
  const [{ friends, incoming }, groups] = await Promise.all([
    getFriendships(supabase, user.id),
    getMyGroups(supabase, user.id),
  ]);

  return (
    <>
      <Logo variant="wordmark" width={120} className="mb-6" />
      <h1 className="sq-title mb-6">Hey {profile.first_name}!</h1>

      <section className="space-y-3">
        <h2 className="sq-section">Waiting on you</h2>
        <ComingSoon stage={4} features="F11–F15" text="Plans that need your free times will show up here." />
      </section>

      <section className="mt-8">
        <h2 className="sq-section mb-3">Requests</h2>
        {incoming.length === 0 ? (
          <p className="sq-card text-muted">You&apos;re all caught up.</p>
        ) : (
          <ul className="sq-card py-2">
            {incoming.map((r) => (
              <PersonRow key={r.friendship_id} person={r.person} detail="Wants to be friends" stacked>
                <RequestButtons friendshipId={r.friendship_id} name={r.person.first_name} />
              </PersonRow>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <ShortcutCard
          href="/friends"
          title="Friends"
          detail={friends.length === 0 ? "Find your squad" : `${friends.length} ${friends.length === 1 ? "friend" : "friends"}`}
        />
        <ShortcutCard
          href="/groups"
          title="Groups"
          detail={groups.length === 0 ? "Start a group" : `${groups.length} ${groups.length === 1 ? "group" : "groups"}`}
        />
      </div>
    </>
  );
}

function ShortcutCard({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className="sq-card sq-card--soft flex items-center justify-between gap-2">
      <span className="min-w-0">
        <span className="sq-card-title block">{title}</span>
        <span className="sq-muted block truncate">{detail}</span>
      </span>
      <span aria-hidden="true" className="text-2xl">
        →
      </span>
    </Link>
  );
}
