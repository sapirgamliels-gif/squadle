"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { todayIL, type Ymd } from "@/lib/calendar";
import { overlapWindows, type SlotLike } from "@/lib/overlap";
import type { Visibility } from "@/lib/types";

export type PlanResult = { ok: true; planId?: number } | { ok: false; error: string };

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
  "Send them a friend request first",
];
const fail = (message: string | undefined, fallback = "That didn't go through. Try again"): PlanResult => ({
  ok: false,
  error: KNOWN.find((k) => message?.includes(k)) ?? fallback,
});
const refresh = () => revalidatePath("/", "layout");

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
  invite: { groupIds: number[]; friendIds: string[]; newFriendIds: string[] },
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

/** The host copies a join request's suggestion into the plan (DECISIONS: the host decides; no voting) */
export async function applySuggestion(
  planId: number,
  s: { date: string | null; time: string | null; location: string | null },
): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const update: Record<string, string> = {};
  if (s.date) update.plan_date = s.date;
  if (s.time) update.start_time = s.time;
  if (s.location) update.location = s.location;
  const { error } = await supabase.from("plans").update(update).eq("plan_id", planId);
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

export async function inviteToPlan(planId: number, groupIds: number[], friendIds: string[]): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("invite_to_plan", {
    p_plan_id: planId,
    p_group_ids: groupIds,
    p_friend_ids: friendIds,
  });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
}

/** Invite someone found by phone: a friend now, anyone else once they accept my friend request */
export async function inviteNewFriend(planId: number, userId: string): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("invite_new_friend", { p_plan_id: planId, p_user: userId });
  if (error) return fail(error.message);
  refresh();
  return { ok: true };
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
export async function answerRequest(participationId: number, approve: boolean): Promise<PlanResult> {
  const { supabase } = await requireUser();
  const { error, count } = await supabase
    .from("plan_participants")
    .update({ status: approve ? "confirmed" : "rejected" }, { count: "exact" })
    .eq("participation_id", participationId)
    .eq("status", "requested");
  if (error || count === 0) return fail(error?.message, "That request isn't waiting anymore");
  refresh();
  return { ok: true };
}

/** Ask to join, optionally suggesting a date, time or place */
export async function requestToJoin(
  planId: number,
  s: { date: string; time: string; location: string },
): Promise<PlanResult> {
  if (s.date && s.date < todayIL()) return { ok: false, error: "Suggest a date that hasn't passed" };
  if (s.location.length > 120) return { ok: false, error: "Keep the place under 120 characters" };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("request_to_join", {
    p_plan_id: planId,
    p_date: s.date || null,
    p_time: s.time || null,
    p_location: s.location.trim() || null,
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
