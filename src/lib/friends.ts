import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Person = {
  user_id: string;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
};

export type FriendshipRow = {
  friendship_id: number;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
  responded_at: string | null;
  requester: Person;
  addressee: Person;
};

export type Friendships = {
  /** Accepted friends, by first name */
  friends: { friendship_id: number; since: string; person: Person }[];
  /** Waiting for me to answer */
  incoming: { friendship_id: number; sent_at: string; person: Person }[];
  /** I asked, no answer yet (a declined request also stays here, quietly) */
  outgoing: { friendship_id: number; sent_at: string; person: Person }[];
};

const PERSON = "user_id, first_name, last_name, avatar_url";

/** All of my friendships, split into friends, incoming and outgoing (F5). RLS returns only my rows. */
export async function getFriendships(supabase: SupabaseClient, me: string): Promise<Friendships> {
  const { data, error } = await supabase
    .from("friendships")
    .select(
      `friendship_id, status, created_at, responded_at,
       requester:users!friendships_requester_id_fkey(${PERSON}),
       addressee:users!friendships_addressee_id_fkey(${PERSON})`,
    )
    .order("created_at", { ascending: false })
    .returns<FriendshipRow[]>();
  if (error) throw error;

  const result: Friendships = { friends: [], incoming: [], outgoing: [] };
  for (const f of data ?? []) {
    const iAsked = f.requester.user_id === me;
    const person = iAsked ? f.addressee : f.requester;
    if (f.status === "accepted") {
      result.friends.push({ friendship_id: f.friendship_id, since: f.responded_at ?? f.created_at, person });
    } else if (iAsked) {
      result.outgoing.push({ friendship_id: f.friendship_id, sent_at: f.created_at, person });
    } else if (f.status === "pending") {
      result.incoming.push({ friendship_id: f.friendship_id, sent_at: f.created_at, person });
    }
  }
  result.friends.sort((a, b) => a.person.first_name.localeCompare(b.person.first_name));
  return result;
}
