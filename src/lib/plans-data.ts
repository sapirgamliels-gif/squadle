import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CoordinationStatus, DayPart } from "@/lib/types";
import { todayIL } from "@/lib/plans";

export type Plan = {
  coordination_id: number;
  group_id: number;
  created_by: string;
  meeting_id: number | null;
  title: string;
  range_start: string;
  range_end: string;
  respond_by: string | null;
  status: CoordinationStatus;
  created_at: string;
};

export type Meetup = {
  meeting_id: number;
  group_id: number | null;
  title: string;
  meeting_date: string;
  start_time: string | null;
  location: string | null;
  status: "scheduled" | "happened" | "cancelled";
};

const PLAN = "coordination_id, group_id, created_by, meeting_id, title, range_start, range_end, respond_by, status, created_at";
const MEETUP = "meeting_id, group_id, title, meeting_date, start_time, location, status";

export type PlanSummary = Plan & { marked: string[] };

/** A group's plans, open ones first, with who has marked times */
export async function getGroupPlans(supabase: SupabaseClient, groupId: number): Promise<PlanSummary[]> {
  const { data, error } = await supabase
    .from("coordinations")
    .select(`${PLAN}, availabilities(user_id)`)
    .eq("group_id", groupId)
    .order("created_at", { ascending: false })
    .returns<(Plan & { availabilities: { user_id: string }[] })[]>();
  if (error) throw error;
  const rank = { open: 0, closed: 1, cancelled: 2 } as const;
  return (data ?? [])
    .map(({ availabilities, ...p }) => ({ ...p, marked: [...new Set(availabilities.map((a) => a.user_id))] }))
    .sort((a, b) => rank[a.status] - rank[b.status]);
}

/** One plan with its marks and, once closed, its meetup. Null when I can't see it. */
export async function getPlan(supabase: SupabaseClient, planId: number) {
  const { data: plan } = await supabase.from("coordinations").select(PLAN).eq("coordination_id", planId).maybeSingle<Plan>();
  if (!plan) return null;
  const [{ data: marks, error }, { data: meetup }] = await Promise.all([
    supabase
      .from("availabilities")
      .select("user_id, slot_date, day_part")
      .eq("coordination_id", planId)
      .returns<{ user_id: string; slot_date: string; day_part: DayPart }[]>(),
    plan.meeting_id
      ? supabase.from("meetings").select(MEETUP).eq("meeting_id", plan.meeting_id).maybeSingle<Meetup>()
      : Promise.resolve({ data: null }),
  ]);
  if (error) throw error;
  return { plan, marks: marks ?? [], meetup };
}

/** Home, "Waiting on you": open plans in my groups where I haven't marked any times yet */
export async function getPlansWaitingOnMe(supabase: SupabaseClient, me: string) {
  const { data, error } = await supabase
    .from("coordinations")
    .select(`${PLAN}, friend_groups(name), availabilities(user_id)`)
    .eq("status", "open")
    .gte("range_end", todayIL())
    .order("range_start")
    .returns<(Plan & { friend_groups: { name: string } | null; availabilities: { user_id: string }[] })[]>();
  if (error) throw error;
  return (data ?? [])
    .filter((p) => !p.availabilities.some((a) => a.user_id === me))
    .map(({ friend_groups, availabilities, ...p }) => ({
      ...p,
      group_name: friend_groups?.name ?? "",
      marked_count: new Set(availabilities.map((a) => a.user_id)).size,
    }));
}

/** A group's upcoming meetups (F9). RSVPs come in stage 5. */
export async function getUpcomingMeetups(supabase: SupabaseClient, groupId: number): Promise<Meetup[]> {
  const { data, error } = await supabase
    .from("meetings")
    .select(MEETUP)
    .eq("group_id", groupId)
    .eq("status", "scheduled")
    .gte("meeting_date", todayIL())
    .order("meeting_date")
    .order("start_time")
    .returns<Meetup[]>();
  if (error) throw error;
  return data ?? [];
}

export function parseId(value: string): number | null {
  return /^\d{1,15}$/.test(value) && Number(value) > 0 ? Number(value) : null;
}
