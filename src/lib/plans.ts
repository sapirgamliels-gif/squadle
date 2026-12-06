import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIL } from "@/lib/calendar";
import type { ParticipationStatus, Person, PlanStatus, Visibility } from "@/lib/types";

const PERSON = "user_id, first_name, last_name, avatar_url";

export type PendingPerson = {
  participation_id: number;
  person: Person;
  status: "invited" | "requested";
  /** A join request's optional message to the host */
  message: string | null;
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
  /** The person viewing */
  me: string;
  myStatus: ParticipationStatus | null;
  /** My own pending join request's message */
  myMessage: string | null;
  /** Confirmed participants, host first (everyone who can see the plan sees them) */
  confirmed: Person[];
  /** Invited, no answer yet: everyone in the plan sees them (DECISIONS) */
  invited: Person[];
  /** I'm in the plan: the host, invited or confirmed (can mark times, suggest places, vote) */
  isMember: boolean;
  /** The place poll: none, open (everyone votes), or tied (the host picks between the leaders) */
  poll: "none" | "open" | "tied";
  /** "Find a time" marks of everyone in the plan (only while it has no date) */
  availability: Availability[];
  /** Places suggested for the plan, with who voted for each (only while it has no location) */
  suggestions: PlaceSuggestion[];
  /** My upcoming free time on the calendar, offered as marks (DECISIONS) */
  mySlots: { slot_date: string; start_time: string; end_time: string }[];
  /** Pending invites and join requests: host only (DECISIONS) */
  pending: PendingPerson[];
  /** Host only: people who get the invite once they accept my friend request */
  awaitingFriends: Person[];
  /** Host only: people invited with a Squadle link who haven't joined yet (DECISIONS) */
  linkInvites: { phone: string; invitedAt: string }[];
  /** Who can see the plan: host only */
  audience: { groupIds: number[]; friendIds: string[] } | null;
};

export type Availability = {
  availability_id: number;
  user_id: string;
  avail_date: string;
  start_time: string;
  end_time: string;
};

export type PlaceSuggestion = {
  suggestion_id: number;
  location: string;
  by: Person;
  voters: string[];
};

type ParticipantRow = {
  participation_id: number;
  status: ParticipationStatus;
  user: Person;
  join_message: string | null;
};

/** A plan as I'm allowed to see it, or null (RLS decides) */
export async function getPlanDetail(supabase: SupabaseClient, planId: number, me: string): Promise<PlanDetail | null> {
  const { data: found } = await supabase
    .from("plans")
    .select(
      `plan_id, title, plan_date, start_time, location, visibility, status, location_poll_opened_at, location_poll_closed_at,
       host:users!plans_host_id_fkey(${PERSON})`,
    )
    .eq("plan_id", planId)
    .maybeSingle<{
      plan_id: number;
      title: string;
      plan_date: string | null;
      start_time: string | null;
      location: string | null;
      visibility: Visibility;
      status: PlanStatus;
      location_poll_opened_at: string | null;
      location_poll_closed_at: string | null;
      host: Person;
    }>();
  if (!found) return null;
  const { location_poll_opened_at: pollOpenedAt, location_poll_closed_at: pollClosedAt, ...plan } = found;
  const isHost = plan.host.user_id === me;
  const active = plan.status === "active";

  // Marks and suggestions are readable only by people in the plan (RLS); asked for while still open
  const [{ data: rows }, groupsRes, friendsRes, waitingRes, availRes, suggestRes, slotsRes, linksRes] = await Promise.all([
    supabase
      .from("plan_participants")
      .select(
        `participation_id, status, join_message, user:users!plan_participants_user_id_fkey(${PERSON})`,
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
    active && !plan.plan_date
      ? supabase
          .from("plan_availability")
          .select("availability_id, user_id, avail_date, start_time, end_time")
          .eq("plan_id", planId)
          .order("avail_date")
          .order("start_time")
          .returns<Availability[]>()
      : null,
    active && !plan.location
      ? supabase
          .from("plan_location_suggestions")
          .select(`suggestion_id, location, by:users!plan_location_suggestions_suggested_by_fkey(${PERSON}), plan_location_votes(user_id)`)
          .eq("plan_id", planId)
          .order("created_at")
          .returns<{ suggestion_id: number; location: string; by: Person; plan_location_votes: { user_id: string }[] }[]>()
      : null,
    active && !plan.plan_date
      ? supabase
          .from("free_slots")
          .select("slot_date, start_time, end_time")
          .eq("owner_id", me)
          .gte("slot_date", todayIL())
          .order("slot_date")
          .order("start_time")
          .limit(30)
      : null,
    // RLS: an inviter reads only their own invitations; links that are used or expired drop out
    isHost && active
      ? supabase
          .from("invitation_plans")
          .select("invitation:invitations!inner(phone, created_at, used_by)")
          .eq("plan_id", planId)
          .is("invitation.used_by", null)
          .gte("invitation.created_at", new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString())
          .returns<{ invitation: { phone: string; created_at: string } }[]>()
      : null,
  ]);

  const all = rows ?? [];
  const mine = all.find((r) => r.user.user_id === me);
  const confirmed = all
    .filter((r) => r.status === "confirmed")
    .map((r) => r.user)
    .sort((a, b) => (a.user_id === plan.host.user_id ? -1 : b.user_id === plan.host.user_id ? 1 : 0));

  const invited = all.filter((r) => r.status === "invited").map((r) => r.user);
  return {
    ...plan,
    isHost,
    me,
    invited,
    isMember: isHost || mine?.status === "invited" || mine?.status === "confirmed",
    poll:
      !active || plan.location || pollOpenedAt === null ? "none" : pollClosedAt === null ? "open" : "tied",
    availability: availRes?.data ?? [],
    suggestions: (suggestRes?.data ?? []).map((s) => ({
      suggestion_id: s.suggestion_id,
      location: s.location,
      by: s.by,
      voters: s.plan_location_votes.map((v) => v.user_id),
    })),
    mySlots: slotsRes?.data ?? [],
    myStatus: mine?.status ?? null,
    myMessage: mine?.status === "requested" ? mine.join_message : null,
    confirmed,
    pending: isHost
      ? all
          .filter((r) => r.status === "invited" || r.status === "requested")
          .map((r) => ({
            participation_id: r.participation_id,
            person: r.user,
            status: r.status as "invited" | "requested",
            message: r.status === "requested" ? r.join_message : null,
          }))
      : [],
    awaitingFriends: (waitingRes?.data ?? []).map((w) => w.friendship.person),
    linkInvites: (linksRes?.data ?? []).map((l) => ({ phone: l.invitation.phone, invitedAt: l.invitation.created_at })),
    audience: isHost
      ? {
          groupIds: (groupsRes?.data ?? []).map((g: { group_id: number }) => g.group_id),
          friendIds: (friendsRes?.data ?? []).map((f: { user_id: string }) => f.user_id),
        }
      : null,
  };
}
