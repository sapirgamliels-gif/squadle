import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Person } from "@/lib/friends";
import type { GroupRole } from "@/lib/types";

/** Group columns members may read (the join-link token is admins-only, through an RPC) */
export const GROUP_COLUMNS = "group_id, name, description, image_url, created_by, created_at";

export type Group = {
  group_id: number;
  name: string;
  description: string | null;
  image_url: string | null;
  created_by: string;
  created_at: string;
};

export type MyGroup = Group & { role: GroupRole; member_count: number; open_plans: number };

export type Member = { role: GroupRole; joined_at: string; person: Person };

/** F7: the groups I'm in, with how many members and open plans each has. RLS returns only my groups. */
export async function getMyGroups(supabase: SupabaseClient, me: string): Promise<MyGroup[]> {
  const { data, error } = await supabase
    .from("friend_groups")
    .select(
      `${GROUP_COLUMNS},
       group_members(user_id, role),
       coordinations(status)`,
    )
    .order("name")
    .returns<(Group & { group_members: { user_id: string; role: GroupRole }[]; coordinations: { status: string }[] })[]>();
  if (error) throw error;

  return (data ?? []).map(({ group_members, coordinations, ...g }) => ({
    ...g,
    role: group_members.find((m) => m.user_id === me)?.role ?? "member",
    member_count: group_members.length,
    open_plans: coordinations.filter((c) => c.status === "open").length,
  }));
}

/** F9: one group with its members (admins first), or null when I'm not in it */
export async function getGroup(supabase: SupabaseClient, groupId: number) {
  const { data: group } = await supabase
    .from("friend_groups")
    .select(GROUP_COLUMNS)
    .eq("group_id", groupId)
    .maybeSingle<Group>();
  if (!group) return null;

  const { data: rows, error } = await supabase
    .from("group_members")
    .select("role, joined_at, person:users(user_id, first_name, last_name, avatar_url)")
    .eq("group_id", groupId)
    .returns<Member[]>();
  if (error) throw error;

  const members = (rows ?? []).sort(
    (a, b) =>
      (a.role === "admin" ? 0 : 1) - (b.role === "admin" ? 0 : 1) ||
      a.person.first_name.localeCompare(b.person.first_name),
  );
  return { group, members };
}

/** Parses a group id from the URL; null for anything that isn't a positive whole number */
export function parseGroupId(value: string): number | null {
  return /^\d{1,15}$/.test(value) && Number(value) > 0 ? Number(value) : null;
}
