import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ParticipationStatus, Person, PlanStatus, Visibility } from "@/lib/types";

const PERSON = "user_id, first_name, last_name, avatar_url";

export type Suggestion = { date: string | null; time: string | null; location: string | null };

export type PendingPerson = {
  participation_id: number;
  person: Person;
  status: "invited" | "requested";
  suggestion: Suggestion | null;
};

export type PlanDetail = {
  plan_id: number;
  title: string;
  plan_date: string | null;
  start_time: string | null;
  location: string | null;
  visibility: Visibility;
  status: PlanStatus;
  host: Person;
  isHost: boolean;
  myStatus: ParticipationStatus | null;
  /** My own pending join request's suggestion */
  mySuggestion: Suggestion | null;
  /** Confirmed participants, host first (everyone who can see the plan sees them) */
  confirmed: Person[];
  /** Pending invites and join requests: host only (DECISIONS) */
  pending: PendingPerson[];
  /** Host only: people who get the invite once they accept my friend request */
  awaitingFriends: Person[];
  /** Who can see the plan: host only */
  audience: { groupIds: number[]; friendIds: string[] } | null;
};

type SuggestionRow = { suggested_date: string | null; suggested_time: string | null; suggested_location: string | null };

type ParticipantRow = {
  participation_id: number;
  status: ParticipationStatus;
  user: Person;
  // One suggestion per request (a 1:1 table): PostgREST returns it as an object
  join_suggestions: SuggestionRow | SuggestionRow[] | null;
};

const toSuggestion = (value: ParticipantRow["join_suggestions"]): Suggestion | null => {
  const one = Array.isArray(value) ? value[0] : value;
  return one ? { date: one.suggested_date, time: one.suggested_time, location: one.suggested_location } : null;
};

/** A plan as I'm allowed to see it, or null (RLS decides) */
export async function getPlanDetail(supabase: SupabaseClient, planId: number, me: string): Promise<PlanDetail | null> {
  const { data: plan } = await supabase
    .from("plans")
    .select(`plan_id, title, plan_date, start_time, location, visibility, status, host:users!plans_host_id_fkey(${PERSON})`)
    .eq("plan_id", planId)
    .maybeSingle<{
      plan_id: number;
      title: string;
      plan_date: string | null;
      start_time: string | null;
      location: string | null;
      visibility: Visibility;
      status: PlanStatus;
      host: Person;
    }>();
  if (!plan) return null;
  const isHost = plan.host.user_id === me;

  const [{ data: rows }, groupsRes, friendsRes, waitingRes] = await Promise.all([
    supabase
      .from("plan_participants")
      .select(
        `participation_id, status, user:users!plan_participants_user_id_fkey(${PERSON}),
         join_suggestions(suggested_date, suggested_time, suggested_location)`,
      )
      .eq("plan_id", planId)
      .order("created_at")
      .returns<ParticipantRow[]>(),
    isHost ? supabase.from("plan_visible_groups").select("group_id").eq("plan_id", planId) : null,
    isHost ? supabase.from("plan_visible_friends").select("user_id").eq("plan_id", planId) : null,
    isHost
      ? supabase
          .from("pending_plan_invites")
          .select(`friendship:friendships(person:users!friendships_addressee_id_fkey(${PERSON}))`)
          .eq("plan_id", planId)
          .returns<{ friendship: { person: Person } }[]>()
      : null,
  ]);

  const all = rows ?? [];
  const mine = all.find((r) => r.user.user_id === me);
  const confirmed = all
    .filter((r) => r.status === "confirmed")
    .map((r) => r.user)
    .sort((a, b) => (a.user_id === plan.host.user_id ? -1 : b.user_id === plan.host.user_id ? 1 : 0));

  return {
    ...plan,
    isHost,
    myStatus: mine?.status ?? null,
    mySuggestion: mine?.status === "requested" ? toSuggestion(mine.join_suggestions) : null,
    confirmed,
    pending: isHost
      ? all
          .filter((r) => r.status === "invited" || r.status === "requested")
          .map((r) => ({
            participation_id: r.participation_id,
            person: r.user,
            status: r.status as "invited" | "requested",
            suggestion: r.status === "requested" ? toSuggestion(r.join_suggestions) : null,
          }))
      : [],
    awaitingFriends: (waitingRes?.data ?? []).map((w) => w.friendship.person),
    audience: isHost
      ? {
          groupIds: (groupsRes?.data ?? []).map((g: { group_id: number }) => g.group_id),
          friendIds: (friendsRes?.data ?? []).map((f: { user_id: string }) => f.user_id),
        }
      : null,
  };
}
