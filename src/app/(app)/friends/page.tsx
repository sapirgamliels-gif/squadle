import { requireUser } from "@/lib/auth";
import { getFriendships } from "@/lib/friends";
import { colorForId } from "@/lib/brand";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { PersonRow } from "@/components/person-row";
import { FriendSearch } from "./friend-search";
import { RequestButtons } from "./request-buttons";
import { RemoveButton } from "./remove-button";
import { InviteCard } from "./invite-card";

export default async function FriendsPage() {
  const { supabase, user, profile } = await requireUser();
  const { friends, incoming, outgoing } = await getFriendships(supabase, user.id);

  return (
    <>
      <PageHeader title="Friends" />

      <section className="sq-card">
        <h2 className="sq-card-title mb-3">Find friends</h2>
        <FriendSearch />
      </section>

      {incoming.length > 0 && (
        <section className="mt-6">
          <h2 className="sq-section mb-2">
            Requests <span className="sq-tag sq-tag--new ml-1 align-middle">{incoming.length}</span>
          </h2>
          <ul className="sq-card py-2">
            {incoming.map((r) => (
              <PersonRow key={r.friendship_id} person={r.person} detail="Wants to be friends" stacked>
                <RequestButtons friendshipId={r.friendship_id} name={r.person.first_name} />
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6">
        <h2 className="sq-section mb-2">
          Your friends <span className="text-muted">{friends.length > 0 ? friends.length : ""}</span>
        </h2>
        {friends.length === 0 ? (
          <p className="sq-card text-muted">No friends here yet. Search above, or invite your squad below.</p>
        ) : (
          <ul className="sq-card divide-y divide-lavender py-1">
            {friends.map((f) => (
              <PersonRow
                key={f.friendship_id}
                person={f.person}
                color={colorForId(f.person.user_id)}
                detail={`Friends since ${formatDate(f.since)}`}
              >
                <RemoveButton friendshipId={f.friendship_id} />
              </PersonRow>
            ))}
          </ul>
        )}
      </section>

      {outgoing.length > 0 && (
        <section className="mt-6">
          <h2 className="sq-section mb-2">Sent</h2>
          <ul className="sq-card py-2">
            {outgoing.map((r) => (
              <PersonRow key={r.friendship_id} person={r.person} detail="Waiting for a reply">
                <RemoveButton friendshipId={r.friendship_id} label="Cancel" confirmLabel="Cancel request" />
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6">
        <InviteCard userId={user.id} firstName={profile.first_name} />
      </section>
    </>
  );
}
