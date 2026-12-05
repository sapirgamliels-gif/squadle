import { requireUser } from "@/lib/auth";
import { addMonths, monthGrid, monthKey, parseMonth, todayIL } from "@/lib/calendar";
import { getFriendships, getMyGroups } from "@/lib/friends";
import type { ParticipationStatus, PlanStatus, Visibility } from "@/lib/types";
import { Calendar } from "./calendar";
import type { CalendarPlan, CalendarSlot } from "./types";

type SlotRow = Omit<CalendarSlot, "group_ids" | "friend_ids"> & {
  free_slot_visible_groups: { group_id: number }[];
  free_slot_visible_friends: { user_id: string }[];
};
type PlanRow = {
  status: ParticipationStatus;
  plan: {
    plan_id: number;
    host_id: string;
    title: string;
    plan_date: string | null;
    start_time: string | null;
    location: string | null;
    status: PlanStatus;
  };
};

/** SPEC 2.2 /homepage: the shared month calendar (DECISIONS: the homepage is the calendar) */
export default async function HomePage({ searchParams }: PageProps<"/homepage">) {
  const params = await searchParams;
  const today = todayIL();
  const { year, month } = parseMonth(typeof params.month === "string" ? params.month : null, today);
  const weeks = monthGrid(year, month);
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];

  const { supabase, user, profile } = await requireUser();
  const [{ friends }, groups, slotsRes, plansRes] = await Promise.all([
    getFriendships(supabase, user.id),
    getMyGroups(supabase),
    // RLS returns my slots and the friends' slots I'm allowed to see
    supabase
      .from("free_slots")
      .select(
        "slot_id, owner_id, slot_date, start_time, end_time, note, visibility, free_slot_visible_groups(group_id), free_slot_visible_friends(user_id)",
      )
      .gte("slot_date", from)
      .lte("slot_date", to)
      .order("start_time")
      .returns<SlotRow[]>(),
    // My plans: confirmed, invited or asked to join
    supabase
      .from("plan_participants")
      .select("status, plan:plans!inner(plan_id, host_id, title, plan_date, start_time, location, status)")
      .eq("user_id", user.id)
      .in("status", ["confirmed", "invited", "requested"])
      .gte("plan.plan_date", from)
      .lte("plan.plan_date", to)
      .returns<PlanRow[]>(),
  ]);

  const slots: CalendarSlot[] = (slotsRes.data ?? []).map(
    ({ free_slot_visible_groups, free_slot_visible_friends, ...s }) => ({
      ...s,
      visibility: s.visibility as Visibility,
      group_ids: free_slot_visible_groups.map((g) => g.group_id),
      friend_ids: free_slot_visible_friends.map((f) => f.user_id),
    }),
  );
  const plans: CalendarPlan[] = (plansRes.data ?? [])
    .filter((r) => r.plan.plan_date && (r.plan.status === "active" || r.status === "confirmed"))
    .map((r) => ({
      plan_id: r.plan.plan_id,
      title: r.plan.title,
      plan_date: r.plan.plan_date!,
      start_time: r.plan.start_time,
      location: r.plan.location,
      status: r.plan.status,
      my_status: r.status,
      is_host: r.plan.host_id === user.id,
    }));

  const prev = addMonths(year, month, -1);
  const next = addMonths(year, month, 1);

  return (
    <Calendar
      year={year}
      month={month}
      weeks={weeks}
      today={today}
      prevMonth={monthKey(prev.year, prev.month)}
      nextMonth={monthKey(next.year, next.month)}
      me={{ user_id: profile.user_id, first_name: profile.first_name, last_name: profile.last_name, avatar_url: profile.avatar_url }}
      friends={friends.map((f) => f.person)}
      groups={groups}
      slots={slots}
      plans={plans}
    />
  );
}
