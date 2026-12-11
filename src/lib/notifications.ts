import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FriendshipStatus, NotificationType, ParticipationStatus, Person, PlanStatus } from "@/lib/types";

const PERSON = "user_id, first_name, last_name, avatar_url";

export type NotificationItem = {
  notification_id: number;
  type: NotificationType;
  created_at: string;
  read: boolean;
  actor: Person | null;
  /** null when I can no longer see the plan (e.g. a cancelled plan I was only invited to) */
  plan: NotificationPlan | null;
  plan_id: number | null;
  friendship: { friendship_id: number; status: FriendshipStatus } | null;
  /** My status in the plan right now, so an invite can be answered from the notification */
  my_plan_status: ParticipationStatus | null;
};

export type NotificationPlan = {
  plan_id: number;
  title: string;
  status: PlanStatus;
  location: string | null;
  plan_date: string | null;
  start_time: string | null;
  /** The place was (or is being) chosen in a poll */
  place_poll: boolean;
  /** The date and time were found with "Find a time" (people marked when they're free) */
  time_poll: boolean;
};

type PlanRow = Omit<NotificationPlan, "place_poll" | "time_poll"> & { location_poll_opened_at: string | null };

type Row = {
  notification_id: number;
  type: NotificationType;
  created_at: string;
  read_at: string | null;
  plan_id: number | null;
  actor: Person | null;
  plan: PlanRow | null;
  friendship: { friendship_id: number; status: FriendshipStatus } | null;
};

const COLUMNS = `notification_id, type, created_at, read_at, plan_id,
  actor:users!notifications_actor_id_fkey(${PERSON}),
  plan:plans(plan_id, title, status, location, plan_date, start_time, location_poll_opened_at),
  friendship:friendships(friendship_id, status)`;

/** My latest notifications (in-app only, DECISIONS) and how many are unread */
export async function getNotifications(supabase: SupabaseClient, me: string) {
  const [{ data }, { count }] = await Promise.all([
    supabase.from("notifications").select(COLUMNS).order("created_at", { ascending: false }).limit(40).returns<Row[]>(),
    supabase.from("notifications").select("notification_id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return { items: await toItems(supabase, me, data ?? []), unread: count ?? 0 };
}

/** One notification, for the live toast (RLS: only my own) */
export async function getNotification(supabase: SupabaseClient, me: string, id: number) {
  const { data } = await supabase.from("notifications").select(COLUMNS).eq("notification_id", id).returns<Row[]>();
  return (await toItems(supabase, me, data ?? []))[0] ?? null;
}

async function toItems(supabase: SupabaseClient, me: string, rows: Row[]): Promise<NotificationItem[]> {

  const planIds = [...new Set(rows.map((r) => r.plan_id).filter((id): id is number => id !== null))];
  const { data: mine } = planIds.length
    ? await supabase.from("plan_participants").select("plan_id, status").eq("user_id", me).in("plan_id", planIds)
    : { data: [] as { plan_id: number; status: ParticipationStatus }[] };
  const myStatus = new Map((mine ?? []).map((r) => [r.plan_id, r.status as ParticipationStatus]));
  // Plans whose date came out of "Find a time": someone marked availability in them (RLS: plans I'm in)
  const updated = [...new Set(rows.filter((r) => r.type === "plan_updated" && r.plan_id).map((r) => r.plan_id!))];
  // Plans whose place came out of a poll: deciding the place clears location_poll_opened_at, so a
  // decided poll is known by its votes (only a poll has votes; RLS: plans I'm in)
  const decided = [...new Set(rows.filter((r) => r.type === "location_decided" && r.plan_id).map((r) => r.plan_id!))];
  const [{ data: marked }, { data: voted }] = await Promise.all([
    updated.length
      ? supabase.from("plan_availability").select("plan_id").in("plan_id", updated).limit(1000)
      : { data: [] as { plan_id: number }[] },
    decided.length
      ? supabase.from("plan_location_suggestions").select("plan_id, plan_location_votes!inner(user_id)").in("plan_id", decided).limit(1000)
      : { data: [] as { plan_id: number }[] },
  ]);
  const timePoll = new Set((marked ?? []).map((r) => r.plan_id));
  const placePoll = new Set((voted ?? []).map((r) => r.plan_id));

  return rows.map((r) => ({
    notification_id: r.notification_id,
    type: r.type,
    created_at: r.created_at,
    read: r.read_at !== null,
    actor: r.actor,
    plan: r.plan && {
      plan_id: r.plan.plan_id,
      title: r.plan.title,
      status: r.plan.status,
      location: r.plan.location,
      plan_date: r.plan.plan_date,
      start_time: r.plan.start_time,
      place_poll: r.plan.location_poll_opened_at !== null || placePoll.has(r.plan.plan_id),
      time_poll: timePoll.has(r.plan.plan_id),
    },
    plan_id: r.plan_id,
    friendship: r.friendship,
    my_plan_status: r.plan_id ? (myStatus.get(r.plan_id) ?? null) : null,
  }));
}
