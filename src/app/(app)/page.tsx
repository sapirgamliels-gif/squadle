import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getFriendships } from "@/lib/friends";
import { getMyGroups } from "@/lib/groups";
import { getPlansWaitingOnMe } from "@/lib/plans-data";
import { formatRange } from "@/lib/plans";
import { Logo } from "@/components/logo";
import { PersonRow } from "@/components/person-row";
import { RequestButtons } from "./friends/request-buttons";

export default async function HomePage() {
  const { supabase, user, profile } = await requireUser();
  const [{ friends, incoming }, groups, waiting] = await Promise.all([
    getFriendships(supabase, user.id),
    getMyGroups(supabase, user.id),
    getPlansWaitingOnMe(supabase, user.id),
  ]);

  return (
    <>
      <Logo variant="wordmark" width={120} className="mb-6" />
      <h1 className="sq-title mb-6">Hey {profile.first_name}!</h1>

      <section className="space-y-3">
        <h2 className="sq-section">Waiting on you</h2>
        {waiting.length === 0 ? (
          <p className="sq-card text-muted">
            {groups.length === 0 ? "Join or start a group, and plans that need your times show up here." : "No plans waiting on you."}
          </p>
        ) : (
          <ul className="space-y-3">
            {waiting.map((p) => (
              <li key={p.coordination_id}>
                <Link href={`/plans/${p.coordination_id}`} className="sq-card flex items-center gap-3 hover:shadow-md">
                  <span className="min-w-0 flex-1">
                    <span className="sq-card-title block truncate">{p.title}</span>
                    <span className="sq-muted block truncate">
                      {p.group_name} · {formatRange(p.range_start, p.range_end)}
                    </span>
                  </span>
                  <span className="sq-tag sq-tag--new shrink-0">Mark yours</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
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
