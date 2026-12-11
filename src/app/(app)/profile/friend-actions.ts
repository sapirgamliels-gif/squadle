"use server";

import { refresh as refreshRoute } from "next/cache";
import { requireUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";
import { squadWords } from "@/lib/format";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export type SearchResult =
  | { found: false; error?: string }
  | {
      found: true;
      user_id: string;
      first_name: string;
      last_name: string;
      avatar_url: string | null;
      relation: "self" | "friends" | "sent" | "received" | "none";
      friendship_id: number | null;
    };

const refresh = () => refreshRoute();

/** Find someone by their full phone number (SPEC 2.2, DECISIONS: friends are searched by phone) */
export async function searchByPhone(input: string): Promise<SearchResult> {
  const phone = normalizePhone(input);
  if (!phone) return { found: false, error: "Enter a full phone number, like 050-123-4567" };
  const { supabase } = await requireUser();
  const { data } = await supabase.rpc("search_user_by_phone", { p_phone: phone });
  const row = (data ?? [])[0];
  if (!row) return { found: false };
  return { found: true, ...row };
}

/** Send a request. If they already asked me, we're friends right away. */
export async function sendFriendRequest(userId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("send_friend_request", { p_user: userId });
  if (error) return { ok: false, error: "That didn't go through. Try again" };
  refresh();
  return { ok: true, message: data === "friends" ? "friends" : "sent" };
}

/** Accept or decline a request someone sent me */
export async function respondToRequest(friendshipId: number, accept: boolean): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("friendships")
    .update({ status: accept ? "accepted" : "declined" }, { count: "exact" })
    .eq("friendship_id", friendshipId)
    .eq("addressee_id", user.id)
    .eq("status", "pending");
  if (error || count === 0) return { ok: false, error: "That request isn't waiting anymore" };
  refresh();
  return { ok: true };
}

/** Remove a friend, or take back a request I sent */
export async function removeFriendship(friendshipId: number): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("friendships").delete().eq("friendship_id", friendshipId);
  if (error) return { ok: false, error: "That didn't go through. Try again" };
  refresh();
  return { ok: true };
}

/** Create or edit a private Friend Group (a "squad" in the app): its name and exactly these members */
export async function saveGroup(groupId: number | null, name: string, memberIds: string[]): Promise<ActionResult> {
  if (!name.trim()) return { ok: false, error: "Give the squad a name" };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("save_friend_group", {
    p_group_id: groupId,
    p_name: name.trim(),
    p_member_ids: memberIds,
  });
  if (error) {
    const known = ["You already have a group with this name", "Give the group a name (up to 60 characters)"];
    return { ok: false, error: squadWords(known.find((k) => error.message.includes(k)) ?? "That didn't save. Try again") };
  }
  refresh();
  return { ok: true };
}

export async function deleteGroup(groupId: number): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("friend_groups").delete().eq("group_id", groupId);
  if (error) return { ok: false, error: "That didn't go through. Try again" };
  refresh();
  return { ok: true };
}
