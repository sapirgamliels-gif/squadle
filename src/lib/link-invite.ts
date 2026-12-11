import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { FriendshipStatus } from "@/lib/types";

/** Someone who signed up through a plan link: who invited them, to which plans, and the friend request */
export type LinkInvite = {
  inviter: { first_name: string; last_name: string };
  friendship: { friendship_id: number; status: FriendshipStatus };
  plans: { plan_id: number; title: string }[];
};

/**
 * DECISIONS "Product tour": people who signed up through a plan's invitation link get a short tour
 * of that plan instead of the main tour. Invitations are readable only by the inviter (RLS), so this
 * reads them on the server with the service key, and only about the signed-in person.
 * null: didn't sign up through a link with an active plan, or declined the inviter's friend request.
 */
export async function getLinkInvite(userId: string): Promise<LinkInvite | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data: inv } = await admin
    .from("invitations")
    .select("invitation_id, inviter_id")
    .eq("used_by", userId)
    .order("used_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ invitation_id: number; inviter_id: string }>();
  if (!inv) return null;

  const [{ data: inviter }, { data: friendship }, { data: links }] = await Promise.all([
    admin.from("users").select("first_name, last_name").eq("user_id", inv.inviter_id).maybeSingle<LinkInvite["inviter"]>(),
    admin
      .from("friendships")
      .select("friendship_id, status")
      .or(`and(requester_id.eq.${inv.inviter_id},addressee_id.eq.${userId}),and(requester_id.eq.${userId},addressee_id.eq.${inv.inviter_id})`)
      .maybeSingle<LinkInvite["friendship"]>(),
    admin
      .from("invitation_plans")
      .select("plan:plans(plan_id, title, status, host_id)")
      .eq("invitation_id", inv.invitation_id)
      .returns<{ plan: { plan_id: number; title: string; status: string; host_id: string } | null }[]>(),
  ]);
  const plans = (links ?? [])
    .map((l) => l.plan)
    .filter((p): p is NonNullable<typeof p> => !!p && p.status === "active" && p.host_id === inv.inviter_id)
    .map(({ plan_id, title }) => ({ plan_id, title }));
  if (!inviter || !friendship || friendship.status === "declined" || plans.length === 0) return null;
  return { inviter, friendship, plans };
}
