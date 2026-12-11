"use server";

import { refresh as refreshRoute } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/auth";
import { getPlanDetail, type PlanDetail } from "@/lib/plans";
import { squadWords } from "@/lib/format";
import { todayIL, type Ymd } from "@/lib/calendar";
import { overlapWindows, type SlotLike } from "@/lib/overlap";
import type { Visibility } from "@/lib/types";

/** plan: the plan as it is now, for changes that only show inside the open plan (no full refresh) */
export type PlanResult = { ok: true; planId?: number; plan?: PlanDetail } | { ok: false; error: string };

// Messages from the database rules that are already written for people
const KNOWN = [
  "A plan can't be set in the past",
  "This plan was cancelled",
  "Only the host can invite people",
  "You can only invite your friends",
  "You can only pick your friends",
  "You can only pick your own groups",
  "Pick who can see this plan",
  "Only the host can change who sees the plan",
  "You're invited. Accept the invite instead",
  "You're already in this plan",
  "You're already part of this plan",
  "We couldn't find that plan",
  "The host can't leave. Cancel the plan instead",
  "That change isn't allowed",
  "That's you",
  "Mark your own free time",
  "Only people in the plan can mark when they're free",
  "The host already picked a date",
  "Pick today or a later date",
  "That overlaps a time you already marked",
  "Only people in the plan can suggest a place",
  "The plan already has a place",
  "A poll needs at least 2 suggestions",
  "Only people in the plan can vote",
  "The poll is closed",
  "The poll is already out",
  "Everyone is voting on the place",
  "Pick one of the tied places",
  "Only the host can end the poll",
  "The end time should be after the start",
  "Send them a friend request first",
];
const fail = (message: string | undefined, fallback = "That didn't go through. Try again"): PlanResult => ({
  ok: false,
  error: squadWords(KNOWN.find((k) => message?.includes(k)) ?? fallback),
});
// Re-render the page being looked at (calendar and open plan). Unlike revalidatePath, this keeps the
// other pages the browser already fetched, so it doesn't re-download them all after every tap.
const refresh = () => refreshRoute();

/**
 * For a change that shows only inside the open plan (not on the calendar): send back just that plan,
 * instead of rebuilding the whole page.
 */
async function planOnly(supabase: SupabaseClient, planId: number, me: string): Promise<PlanResult> {
  const plan = await getPlanDetail(supabase, planId, me);
  if (!plan) {
    refresh();
    return { ok: true };
  }
  return { ok: true, plan };
}

export type PlanDetailsInput = { title: string; date: string; time: string; location: string };
export type PlanAudienceInput = { visibility: Visibility; groupIds: number[]; friendIds: string[] };

function checkDetails(d: PlanDetailsInput): string | null {
  if (!d.title.trim()) return "Give the plan a name";
  if (d.title.trim().length > 80) return "Keep the name under 80 characters";
  if (d.location.trim().length > 120) return "Keep the place under 120 characters";
  if (d.time && !d.date) return "Pick a date for the time";
  if (d.date && d.date < todayIL()) return "A plan can't be set in the past";
  return null;
}

/** Make a plan (SPEC 3.2): only the title is required; invites copy group members once */
export async function createPlan(
  details: PlanDetailsInput,
  audience: PlanAudienceInput,
  invite: { groupIds: number[]; friendIds: string[]; newFriendIds: string[]; invitePhones?: string[] },
): Promise<PlanResult> {
  const problem = checkDetails(details);
  if (problem) return { ok: false, error: problem };
  if (audience.visibility === "custom" && audience.groupIds.length + audience.friendIds.length === 0)
    return { ok: false, error: "Pick who can see this plan" };

  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_plan", {
    p_title: details.title.trim(),
    p_date: details.date || null,
    p_start: details.time || null,
    p_location: details.location.trim() || null,
    p_visibility: audience.visibility,
    p_visible_group_ids: audience.groupIds,
    p_visible_friend_ids: audience.friendIds,
    p_invite_group_ids: invite.groupIds,
    p_invite_friend_ids: invite.friendIds,
    // Not friends yet: a friend request goes out, with the invite waiting on it
    p_new_friend_ids: invite.newFriendIds,
  });
  if (error) return fail(error.message, "The plan didn't save. Try again");
  // People not on Squadle yet who got my link while I made the plan: their link now also invites them here
  for (const phone of invite.invitePhones ?? [])
    await supabase.rpc("create_invitation", { p_phone: phone, p_plan_id: data as number });
  refresh();
  return { ok: true, planId: data as number };
}

/** The host edits the details and who can see the plan */
export async function updatePlan(planId: number, details: PlanDetailsInput, audience: PlanAudienceInput): Promise<PlanResult> {
  const problem = checkDetails(details);
  if (problem) return { ok: false, error: problem };
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("plans")
    .update({
      title: details.title.trim(),
      plan_date: details.date || null,
      start_time: details.time || null,
      location: details.location.trim() || null,
    })
    .eq("plan_id", planId);
  if (error) return fail(error.message, "The plan didn't save. Try again");
  const { error: audienceError } = await supabase.rpc("set_plan_audience", {
    p_plan_id: planId,
    p_visibility: audience.visibility,
    p_group_ids: audience.groupIds,
    p_friend_ids: audience.friendIds,
  });
  if (audienceError) return fail(audienceError.message);
  refresh();
  return { ok: true };
}

export async function inviteToPlan(planId: number, groupIds: number[], friendIds: string[]): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.rpc("invite_to_plan", {
    p_plan_id: planId,
    p_group_ids: groupIds,
    p_friend_ids: friendIds,
  });
  if (error) return fail(error.message);
  return planOnly(supabase, planId, user.id);
}

/** Invite someone found by phone: a friend now, anyone else once they accept my friend request */
export async function inviteNewFriend(planId: number, userId: string): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.rpc("invite_new_friend", { p_plan_id: planId, p_user: userId });
  if (error) return fail(error.message);
  return planOnly(supabase, planId, user.id);
}

/** Accept or decline an invite */
export async function answerInvite(planId: number, accept: boolean): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("plan_participants")
    .update({ status: accept ? "confirmed" : "declined" }, { count: "exact" })
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .eq("status", "invited");
  if (error || count === 0) return fail(error?.message, "That invite isn't waiting anymore");
  refresh();
  return { ok: true };
}

/** The host approves or declines a join request */
export async function answerRequest(planId: number, participationId: number, approve: boolean): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("plan_participants")
    .update({ status: approve ? "confirmed" : "rejected" }, { count: "exact" })
    .eq("participation_id", participationId)
    .eq("plan_id", planId)
    .eq("status", "requested");
  if (error || count === 0) return fail(error?.message, "That request isn't waiting anymore");
  return planOnly(supabase, planId, user.id);
}

/** Ask to join, with an optional short message to the host */
export async function requestToJoin(planId: number, message: string): Promise<PlanResult> {
  if (message.trim().length > 200) return { ok: false, error: "Keep the message under 200 characters" };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("request_to_join", {
    p_plan_id: planId,
    p_message: message.trim() || null,
  });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

export async function leavePlan(planId: number): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("plan_participants")
    .update({ status: "left" }, { count: "exact" })
    .eq("plan_id", planId)
    .eq("user_id", user.id)
    .eq("status", "confirmed");
  if (error || count === 0) return fail(error?.message);
  refresh();
  return { ok: true };
}

/** The host cancels; everyone involved is notified (by the database) */
export async function cancelPlan(planId: number): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("plans").update({ status: "cancelled" }).eq("plan_id", planId);
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

export type FreeTogether = { date: Ymd; start: string; end: string };

/**
 * When are all these people free at the same time (DECISIONS: in plan creation, after the host
 * picks invitees)? Looks at the next 60 days of the free time they share with me.
 */
export async function findFreeTogether(personIds: string[]): Promise<FreeTogether[]> {
  const ids = [...new Set(personIds)].slice(0, 50);
  if (ids.length === 0) return [];
  const { supabase } = await requireUser();
  const from = todayIL();
  const until = new Date(`${from}T00:00:00Z`);
  until.setUTCDate(until.getUTCDate() + 60);
  const { data } = await supabase
    .from("free_slots")
    .select("owner_id, slot_date, start_time, end_time")
    .in("owner_id", ids)
    .gte("slot_date", from)
    .lte("slot_date", until.toISOString().slice(0, 10))
    .returns<SlotLike[]>();

  const byDay = new Map<Ymd, SlotLike[]>();
  for (const s of data ?? []) byDay.set(s.slot_date, [...(byDay.get(s.slot_date) ?? []), s]);
  const everyone = new Set(ids);
  const result: FreeTogether[] = [];
  for (const [date, slots] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    for (const w of overlapWindows(slots, everyone, ids.length)) result.push({ date, start: w.start, end: w.end });
  }
  return result.slice(0, 20);
}

// ------------------------------------------------------------ Find a time

const TIME = /^([01]\d|2[0-4]):[0-5]\d$/;

/** Mark when I'm free for this plan ("all day" = 00:00–24:00) */
/**
 * Paint a range on a day of the grid as free (merges with my touching marks) or not free
 * (cuts my marks there). Whole day = 00:00–24:00 (DECISIONS "All day").
 */
export async function paintAvailability(
  planId: number,
  date: string,
  start: string,
  end: string,
  free: boolean,
): Promise<PlanResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Pick a date" };
  if (date < todayIL()) return { ok: false, error: "Pick today or a later date" };
  if (!TIME.test(start) || !TIME.test(end) || start === "24:00") return { ok: false, error: "Pick a start and end time" };
  if (end <= start) return { ok: false, error: "The end time should be after the start" };
  const { supabase, user } = await requireUser();
  const { error } = await supabase.rpc("paint_availability", {
    p_plan_id: planId,
    p_date: date,
    p_start: start,
    p_end: end,
    p_free: free,
  });
  if (error) return fail(error.message);
  return planOnly(supabase, planId, user.id);
}

/** Mark my free time from my calendar on these days (DECISIONS: pre-filled from free slots) */
export async function fillFromCalendar(planId: number, dates: string[]): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const today = todayIL();
  const { data: slots } = await supabase
    .from("free_slots")
    .select("slot_date, start_time, end_time")
    .eq("owner_id", user.id)
    .in("slot_date", dates.filter((d) => d >= today));
  if (!slots?.length) return { ok: false, error: "No free time on your calendar these days" };
  for (const s of slots) {
    const { error } = await supabase.rpc("paint_availability", {
      p_plan_id: planId,
      p_date: s.slot_date,
      p_start: s.start_time,
      p_end: s.end_time,
      p_free: true,
    });
    if (error) return fail(error.message);
  }
  return planOnly(supabase, planId, user.id);
}

/** The host picks the date and the exact start time (DECISIONS: marking closes, everyone hears) */
export async function pickTime(planId: number, date: string, time: string): Promise<PlanResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TIME.test(time) || time === "24:00")
    return { ok: false, error: "Pick a start time" };
  const { supabase } = await requireUser();
  const { error, count } = await supabase
    .from("plans")
    .update({ plan_date: date, start_time: time }, { count: "exact" })
    .eq("plan_id", planId);
  if (error || count === 0) return fail(error?.message, "Only the host can pick the time");
  refresh();
  return { ok: true };
}

/** The open plan as it is now (after someone else changed something that shows only in the plan) */
export async function loadPlan(planId: number): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  return planOnly(supabase, planId, user.id);
}

// --------------------------------------------------------------- Location

export async function suggestPlace(planId: number, place: string): Promise<PlanResult> {
  const text = place.trim();
  if (!text) return { ok: false, error: "Write a place" };
  if (text.length > 120) return { ok: false, error: "Keep the place under 120 characters" };
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("plan_location_suggestions")
    .insert({ plan_id: planId, suggested_by: user.id, location: text });
  if (error) return fail(error.code === "23505" ? "Someone already suggested that place" : error.message);
  return planOnly(supabase, planId, user.id);
}

export async function removeSuggestion(planId: number, suggestionId: number): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("plan_location_suggestions")
    .delete({ count: "exact" })
    .eq("suggestion_id", suggestionId)
    .eq("plan_id", planId);
  if (error || count === 0) return fail(error?.message, "That suggestion can't be removed");
  return planOnly(supabase, planId, user.id);
}

/** The host lets everyone in the plan vote on the suggestions */
export async function openPoll(planId: number): Promise<PlanResult> {
  const { supabase, user } = await requireUser();
  const { error, count } = await supabase
    .from("plans")
    .update({ location_poll_opened_at: new Date().toISOString() }, { count: "exact" })
    .eq("plan_id", planId);
  if (error || count === 0) return fail(error?.message, "Only the host can send a poll");
  return planOnly(supabase, planId, user.id);
}

/** Vote for a place (replaces my earlier vote in this poll) */
export async function vote(suggestionId: number): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("vote_location", { p_suggestion_id: suggestionId });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

/** The host ends the poll early: the most votes wins; on a tie the host picks */
export async function endPoll(planId: number): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("end_location_poll", { p_plan_id: planId });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

/** The host decides: a suggestion becomes the place (no poll), or one of the tied places after a poll */
export async function pickPlace(planId: number, suggestionId: number): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { data: s } = await supabase
    .from("plan_location_suggestions")
    .select("location")
    .eq("suggestion_id", suggestionId)
    .eq("plan_id", planId)
    .maybeSingle();
  if (!s) return { ok: false, error: "That suggestion is gone" };
  const { error, count } = await supabase
    .from("plans")
    .update({ location: s.location }, { count: "exact" })
    .eq("plan_id", planId);
  if (error || count === 0) return fail(error?.message, "Only the host can pick the place");
  refresh();
  return { ok: true };
}
