import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getFriendships } from "@/lib/friends";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getGroup, parseGroupId, type Member } from "@/lib/groups";
import { LABELS } from "@/lib/types";
import { GroupImage } from "@/components/group-image";
import { ComingSoon } from "@/components/coming-soon";
import { PersonRow } from "@/components/person-row";
import { FormMessage } from "@/components/form-message";
import { AddMemberButton, LeaveButton, MemberActions } from "./member-buttons";
import { JoinLinkCard } from "./join-link-card";

// Group page tabs (spec section 5): Plans · Meetups · Album · Members
const TABS = [
  { id: "plans", label: "Plans" },
  { id: "meetups", label: "Meetups" },
  { id: "album", label: "Album" },
  { id: "members", label: "Members" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** F9: a group's page. Only members get in (RLS hides the group from everyone else). */
export default async function GroupPage({ params, searchParams }: PageProps<"/groups/[groupId]">) {
  const groupId = parseGroupId((await params).groupId);
  if (!groupId) notFound();
  const query = await searchParams;
  // Plans, meetups and the album come in later stages, so Members opens first for now
  const tab: Tab = TABS.some((t) => t.id === query.tab) ? (query.tab as Tab) : "members";

  const { supabase, user } = await requireUser();
  const data = await getGroup(supabase, groupId);
  if (!data) notFound();
  const { group, members } = data;

  const isAdmin = members.some((m) => m.person.user_id === user.id && m.role === "admin");
  const adminCount = members.filter((m) => m.role === "admin").length;

  return (
    <>
      <Link href="/groups" className="sq-muted mb-3 inline-block font-semibold hover:underline">
        ← Groups
      </Link>

      <header className="mb-5 flex items-start gap-4">
        <GroupImage group={group} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="sq-title break-words">{group.name}</h1>
          {group.description && <p className="mt-1 text-muted">{group.description}</p>}
          <p className="sq-muted mt-1">
            {members.length} {members.length === 1 ? "member" : "members"}
            {isAdmin && (
              <>
                {" · "}
                <Link href={`/groups/${groupId}/edit`} className="font-bold text-blue hover:underline">
                  Edit group
                </Link>
              </>
            )}
          </p>
        </div>
      </header>

      <nav aria-label="Group" className="mb-5 grid grid-cols-4 gap-1 rounded-full bg-lavender p-1">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/groups/${groupId}?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`rounded-full py-2 text-center text-[14px] font-bold ${
              tab === t.id ? "bg-white text-navy shadow-sm" : "text-muted"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "plans" && (
        <ComingSoon stage={4} features="F11–F15" text="Start a plan, mark when you're free, and see when everyone can make it." />
      )}
      {tab === "meetups" && (
        <ComingSoon stage={5} features="F22–F25" text="Upcoming meetups for this group, with who's going." />
      )}
      {tab === "album" && (
        <ComingSoon stage={7} features="F26–F27" text="Photos from every meetup of this group, in one place." />
      )}
      {tab === "members" && (
        <MembersTab
          groupId={groupId}
          me={user.id}
          isAdmin={isAdmin}
          adminCount={adminCount}
          members={members}
          justCreated={query.new === "1"}
          supabase={supabase}
        />
      )}
    </>
  );
}

async function MembersTab({
  groupId,
  me,
  isAdmin,
  adminCount,
  members,
  justCreated,
  supabase,
}: {
  groupId: number;
  me: string;
  isAdmin: boolean;
  adminCount: number;
  members: Member[];
  justCreated: boolean;
  supabase: SupabaseClient;
}) {
  const inGroup = new Set(members.map((m) => m.person.user_id));
  const friendsToAdd = isAdmin
    ? (await getFriendships(supabase, me)).friends.filter((f) => !inGroup.has(f.person.user_id))
    : [];
  const { data: token } = isAdmin
    ? await supabase.rpc("group_invite_token", { p_group_id: groupId })
    : { data: null };

  const iAmLastAdmin = isAdmin && adminCount === 1 && members.length > 1;

  return (
    <div className="space-y-6">
      {justCreated && <FormMessage notice="Your group is ready! Now add your friends." />}

      <section>
        <h2 className="sq-section mb-2">Members</h2>
        <ul className="sq-card divide-y divide-lavender py-1">
          {members.map((m) => {
            const isMe = m.person.user_id === me;
            return (
              <PersonRow
                key={m.person.user_id}
                person={m.person}
                detail={
                  <>
                    {m.role === "admin" && <span className="sq-tag sq-tag--soft mr-1.5">{LABELS.role.admin}</span>}
                    {isMe && "You"}
                  </>
                }
              >
                {isAdmin && !isMe && (
                  <MemberActions
                    groupId={groupId}
                    userId={m.person.user_id}
                    name={m.person.first_name}
                    role={m.role}
                  />
                )}
              </PersonRow>
            );
          })}
        </ul>
      </section>

      {isAdmin && (
        <section>
          <h2 className="sq-section mb-2">Add friends</h2>
          {friendsToAdd.length === 0 ? (
            <p className="sq-card text-muted">
              All your friends are in. Add more on the{" "}
              <Link href="/friends" className="font-bold text-blue hover:underline">
                Friends
              </Link>{" "}
              page, or share the join link below.
            </p>
          ) : (
            <ul className="sq-card divide-y divide-lavender py-1">
              {friendsToAdd.map((f) => (
                <PersonRow key={f.person.user_id} person={f.person}>
                  <AddMemberButton groupId={groupId} userId={f.person.user_id} />
                </PersonRow>
              ))}
            </ul>
          )}
        </section>
      )}

      {isAdmin && typeof token === "string" && <JoinLinkCard groupId={groupId} initialToken={token} />}

      <section className="pt-2 text-center">
        <LeaveButton groupId={groupId} blocked={iAmLastAdmin} lastMember={members.length === 1} />
      </section>
    </div>
  );
}
