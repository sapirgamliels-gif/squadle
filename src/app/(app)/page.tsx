import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getFriendships } from "@/lib/friends";
import { Logo } from "@/components/logo";
import { ComingSoon } from "@/components/coming-soon";
import { PersonRow } from "@/components/person-row";
import { RequestButtons } from "./friends/request-buttons";

export default async function HomePage() {
  const { supabase, user, profile } = await requireUser();
  const { friends, incoming } = await getFriendships(supabase, user.id);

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

      <Link href="/friends" className="sq-card sq-card--soft mt-4 flex items-center justify-between">
        <span>
          <span className="sq-card-title block">Friends</span>
          <span className="sq-muted">
            {friends.length === 0 ? "Find your squad" : `${friends.length} ${friends.length === 1 ? "friend" : "friends"}`}
          </span>
        </span>
        <span aria-hidden="true" className="text-2xl">
          →
        </span>
      </Link>
    </>
  );
}
