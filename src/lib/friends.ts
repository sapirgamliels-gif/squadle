import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Person } from "@/lib/types";

const PERSON = "user_id, first_name, last_name, avatar_url";

type Row = {
  friendship_id: number;
  status: "pending" | "accepted" | "declined";
  requester: Person;
  addressee: Person;
};

export type FriendLink = { friendship_id: number; person: Person };

/** My friends, requests waiting for me, and requests I sent that are still waiting */
export async function getFriendships(supabase: SupabaseClient, me: string) {
  const { data } = await supabase
    .from("friendships")
    .select(
      `friendship_id, status,
       requester:users!friendships_requester_id_fkey(${PERSON}),
       addressee:users!friendships_addressee_id_fkey(${PERSON})`,
    )
    .order("created_at", { ascending: false })
    .returns<Row[]>();

  const rows = data ?? [];
  const other = (r: Row) => (r.requester.user_id === me ? r.addressee : r.requester);
  const link = (r: Row): FriendLink => ({ friendship_id: r.friendship_id, person: other(r) });
  const byName = (a: FriendLink, b: FriendLink) =>
    `${a.person.first_name} ${a.person.last_name}`.localeCompare(`${b.person.first_name} ${b.person.last_name}`);

  return {
    friends: rows.filter((r) => r.status === "accepted").map(link).sort(byName),
    incoming: rows.filter((r) => r.status === "pending" && r.addressee.user_id === me).map(link),
    // A declined request still looks "sent" to the person who sent it
    outgoing: rows.filter((r) => r.status !== "accepted" && r.requester.user_id === me).map(link),
  };
}

export type FriendGroup = { group_id: number; name: string; member_ids: string[] };

/** My private Friend Groups with their members */
export async function getMyGroups(supabase: SupabaseClient): Promise<FriendGroup[]> {
  const { data } = await supabase
    .from("friend_groups")
    .select("group_id, name, friend_group_members(member_id)")
    .order("name")
    .returns<{ group_id: number; name: string; friend_group_members: { member_id: string }[] }[]>();
  return (data ?? []).map((g) => ({
    group_id: g.group_id,
    name: g.name,
    member_ids: g.friend_group_members.map((m) => m.member_id),
  }));
}
