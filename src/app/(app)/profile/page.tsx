import { requireUser } from "@/lib/auth";
import { formatDate, fullName } from "@/lib/format";
import { getFriendships, getMyGroups } from "@/lib/friends";
import { PageHeader } from "@/components/page-header";
import { PersonRow } from "@/components/person-row";
import { SubmitButton } from "@/components/submit-button";
import { signOut } from "@/app/(auth)/actions";
import { ProfileForm } from "./profile-form";
import { FriendSearch } from "./friend-search";
import { RemoveButton, RequestButtons } from "./friend-buttons";
import { FriendGroups } from "./friend-groups";
import { DemoSwap, ReplayTour } from "./demo-swap";

/** SPEC 2.2 /profile: my details, friends (search by phone, requests) and private Friend Groups */
export default async function ProfilePage() {
  const { supabase, user, profile } = await requireUser();
  const [{ friends, incoming, outgoing }, groups] = await Promise.all([
    getFriendships(supabase, user.id),
    getMyGroups(supabase),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader title="Profile" subtitle={`In the squad since ${formatDate(profile.created_at)}`} />

      <section className="sq-card">
        <ProfileForm profile={profile} />
      </section>

      <section className="space-y-3" aria-labelledby="friends-title">
        <h2 id="friends-title" className="sq-section">
          Friends
        </h2>
        <div className="sq-card">
          <FriendSearch />
        </div>

        <DemoSwap show="friends">
          {incoming.length > 0 && (
            <div className="sq-card">
              <h3 className="sq-card-title">Friend requests</h3>
              <ul>
                {incoming.map(({ friendship_id, person }) => (
                  <PersonRow key={friendship_id} person={person} detail="Wants to be friends">
                    <RequestButtons friendshipId={friendship_id} name={fullName(person)} />
                  </PersonRow>
                ))}
              </ul>
            </div>
          )}

          <div className="sq-card">
            <h3 className="sq-card-title">
              Your friends <span className="sq-muted">({friends.length})</span>
            </h3>
            {friends.length === 0 ? (
              <p className="sq-muted mt-1">Find friends by their phone number to start planning together.</p>
            ) : (
              <ul>
                {friends.map(({ friendship_id, person }) => (
                  <PersonRow key={friendship_id} person={person}>
                    <RemoveButton friendshipId={friendship_id} name={fullName(person)} />
                  </PersonRow>
                ))}
              </ul>
            )}
          </div>

          {outgoing.length > 0 && (
            <div className="sq-card">
              <h3 className="sq-card-title">Waiting for an answer</h3>
              <ul>
                {outgoing.map(({ friendship_id, person }) => (
                  <PersonRow key={friendship_id} person={person} detail="Request sent">
                    <RemoveButton
                      friendshipId={friendship_id}
                      name={fullName(person)}
                      label="Cancel"
                      confirmLabel="Yes, cancel"
                    />
                  </PersonRow>
                ))}
              </ul>
            </div>
          )}
        </DemoSwap>
      </section>

      <section className="space-y-3" aria-labelledby="groups-title">
        <h2 id="groups-title" className="sq-section">
          Your squads
        </h2>
        <DemoSwap show="squads">
          <FriendGroups groups={groups} friends={friends} />
        </DemoSwap>
      </section>

      <div className="space-y-2">
        <ReplayTour />
        <form action={signOut}>
          <SubmitButton variant="ghost" pendingText="Logging out…">
            Log out
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
