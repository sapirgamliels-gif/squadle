"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export type SearchResult = {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  relation: "none" | "friends" | "sent" | "received";
  friendship_id: number | null;
};

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

function refresh() {
  revalidatePath("/", "layout");
}

/** F3: search by name, exact email or full phone number */
export async function searchUsers(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("search_users", { p_query: q });
  if (error) return [];
  return (data ?? []) as SearchResult[];
}

/** F3: send a request. If they already asked you, you're friends right away. */
export async function sendFriendRequest(userId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("send_friend_request", { p_user_id: userId });
  if (error) return { ok: false, error: error.message || "That didn't go through. Try again" };
  refresh();
  if (data === "friends") return { ok: true, message: "You're friends now!" };
  return { ok: true, message: "Request sent" };
}

/** F4: accept or decline an incoming request */
export async function respondToRequest(friendshipId: number, accept: boolean): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("friendships")
    .update({ status: accept ? "accepted" : "rejected" }, { count: "exact" })
    .eq("friendship_id", friendshipId)
    .eq("addressee_id", user.id)
    .eq("status", "pending");
  if (error || count === 0) return { ok: false, error: "That request isn't waiting anymore" };
  refresh();
  return { ok: true, message: accept ? "You're friends now!" : undefined };
}

/** F5: remove a friend, or take back a request you sent */
export async function removeFriendship(friendshipId: number): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("friendships").delete().eq("friendship_id", friendshipId);
  if (error) return { ok: false, error: "That didn't go through. Try again" };
  refresh();
  return { ok: true };
}
