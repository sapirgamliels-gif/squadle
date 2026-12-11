import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { addMonths, monthGrid, monthKey, parseMonth, todayIL } from "@/lib/calendar";
import { getFriendships, getMyGroups } from "@/lib/friends";
import { getPlanDetail } from "@/lib/plans";
import { TourCards } from "./tour-cards";
import type { ParticipationStatus, PlanStatus, Visibility } from "@/lib/types";
import { Calendar } from "./calendar";
import { OVERLAP_COOKIE, readOverlapFilter } from "./overlap-filter";
import type { CalendarPlan, CalendarSlot } from "./types";

type SlotRow = Omit<CalendarSlot, "group_ids" | "friend_ids"> & {
  free_slot_visible_groups: { group_id: number }[];
  free_slot_visible_friends: { user_id: string }[];
};
type PlanRow = {
  plan_id: number;
  host_id: string;
  title: string;
  plan_date: string | null;
  start_time: string | null;
  location: string | null;
  status: PlanStatus;
};
const UPCOMING_LIMIT = 10;
const PLAN_COLUMNS = "plan_id, host_id, title, plan_date, start_time, location, status";

/** SPEC 2.2 /homepage: the shared month calendar (DECISIONS: the homepage is the calendar) */
export default async function HomePage({ searchParams }: PageProps<"/homepage">) {
  const params = await searchParams;
  const today = todayIL();
  const { year, month } = parseMonth(typeof params.month === "string" ? params.month : null, today);
  const weeks = monthGrid(year, month);
  const from = weeks[0][0];
  const to = weeks[weeks.length - 1][6];

  const planParam = typeof params.plan === "string" ? params.plan : null;
  const planId = planParam && /^\d{1,18}$/.test(planParam) ? Number(planParam) : null;

  const { supabase, user, profile } = await requireUser();
  const [{ friends }, groups, slotsRes, datedRes, undatedRes, upcomingRes, mineRes, openPlan] = await Promise.all([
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
    // Plans I can see (RLS): mine, ones I'm invited to or asked to join, and ones shared with me
    supabase.from("plans").select(PLAN_COLUMNS).gte("plan_date", from).lte("plan_date", to).returns<PlanRow[]>(),
    // Plans without a date yet (not on the calendar grid)
    supabase.from("plans").select(PLAN_COLUMNS).is("plan_date", null).eq("status", "active").returns<PlanRow[]>(),
    // Upcoming plans (any month), soonest first: a date set, from today on
    supabase
      .from("plans")
      .select(PLAN_COLUMNS)
      .not("plan_date", "is", null)
      .gte("plan_date", today)
      .eq("status", "active")
      .order("plan_date")
      .order("start_time", { nullsFirst: false })
      .limit(UPCOMING_LIMIT)
      .returns<PlanRow[]>(),
    supabase.from("plan_participants").select("plan_id, status").eq("user_id", user.id).returns<{ plan_id: number; status: ParticipationStatus }[]>(),
    planId ? getPlanDetail(supabase, planId, user.id) : null,
  ]);

  const slots: CalendarSlot[] = (slotsRes.data ?? []).map(
    ({ free_slot_visible_groups, free_slot_visible_friends, ...s }) => ({
      ...s,
      visibility: s.visibility as Visibility,
      group_ids: free_slot_visible_groups.map((g) => g.group_id),
      friend_ids: free_slot_visible_friends.map((f) => f.user_id),
    }),
  );
  const myStatus = new Map((mineRes.data ?? []).map((r) => [r.plan_id, r.status]));
  const toCalendarPlan = (p: PlanRow): CalendarPlan => ({
    plan_id: p.plan_id,
    title: p.title,
    plan_date: p.plan_date,
    start_time: p.start_time,
    location: p.location,
    status: p.status,
    my_status: myStatus.get(p.plan_id) ?? null,
    is_host: p.host_id === user.id,
  });
  const byTime = (a: CalendarPlan, b: CalendarPlan) => (a.start_time ?? "99").localeCompare(b.start_time ?? "99");
  const plans = (datedRes.data ?? []).map(toCalendarPlan).sort(byTime);
  const undated = (undatedRes.data ?? []).map(toCalendarPlan);
  const upcoming = (upcomingRes.data ?? []).map(toCalendarPlan);

  // The heatmap filter I picked last time (DECISIONS: remembered after a reload)
  const overlapFilter = readOverlapFilter((await cookies()).get(OVERLAP_COOKIE)?.value, user.id);

  const prev = addMonths(year, month, -1);
  const next = addMonths(year, month, 1);

  return (
    <>
      <TourCards />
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
        undated={undated}
        upcoming={upcoming}
        monthParam={typeof params.month === "string" ? params.month : null}
        openPlan={openPlan}
        planNotFound={planParam !== null && !openPlan}
        overlapFilter={overlapFilter}
      />
    </>
  );
}
