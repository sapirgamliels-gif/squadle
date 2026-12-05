"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { DAY_PARTS, daysBetween, todayIL } from "@/lib/plans";
import type { DayPart } from "@/lib/types";

export type PlanFormState = { error?: string; values?: Record<string, string> } | undefined;
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function refresh() {
  revalidatePath("/", "layout");
}

/** F11: open a plan in a group: a title, a date range of up to 31 days, and an optional reply-by date */
export async function createPlan(groupId: number, _prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const { supabase, user } = await requireUser();
  const title = String(formData.get("title") ?? "").trim();
  const start = String(formData.get("range_start") ?? "");
  const end = String(formData.get("range_end") ?? "");
  const respondBy = String(formData.get("respond_by") ?? "");
  const values = { title, range_start: start, range_end: end, respond_by: respondBy };

  if (!title) return { error: "Give the plan a title, like “Beer night”", values };
  if (title.length > 80) return { error: "Keep the title under 80 characters", values };
  if (!DATE.test(start) || !DATE.test(end)) return { error: "Pick the first and last dates", values };
  if (start < todayIL()) return { error: "The dates can't start in the past", values };
  if (end < start) return { error: "The last date has to be on or after the first", values };
  if (daysBetween(start, end) > 30) return { error: "Keep it to 31 days or less", values };
  if (respondBy && (!DATE.test(respondBy) || respondBy < todayIL() || respondBy > end))
    return { error: "The reply-by date has to be between today and the last date", values };

  const { data, error } = await supabase
    .from("coordinations")
    .insert({
      group_id: groupId,
      created_by: user.id,
      title,
      range_start: start,
      range_end: end,
      respond_by: respondBy || null,
    })
    .select("coordination_id")
    .single();
  if (error || !data) return { error: error?.message || "That didn't save. Try again", values };

  refresh();
  redirect(`/plans/${data.coordination_id}?new=1`);
}

/** F12: save my free times. The whole set replaces what I saved before. */
export async function saveAvailability(
  planId: number,
  slots: { date: string; part: DayPart }[],
): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const clean = slots.filter((s) => DATE.test(s.date) && DAY_PARTS.includes(s.part)).slice(0, 200);
  const { error } = await supabase.rpc("set_my_availability", { p_coordination_id: planId, p_slots: clean });
  if (error) return { ok: false, error: error.message || "That didn't save. Try again" };
  refresh();
  return { ok: true, message: clean.length === 0 ? "Saved: you're not free on any of these" : "Saved!" };
}

/** F15: the organizer (or an admin) picks the slot. Creates the meetup and closes the plan. */
export async function closePlan(
  planId: number,
  pick: { date: string; time: string; location: string; title: string },
): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!DATE.test(pick.date)) return { ok: false, error: "Pick a date" };
  if (pick.time && !TIME.test(pick.time)) return { ok: false, error: "That time doesn't look right" };
  if (pick.location.length > 120) return { ok: false, error: "Keep the place under 120 characters" };

  const { error } = await supabase.rpc("close_coordination", {
    p_coordination_id: planId,
    p_date: pick.date,
    p_start_time: pick.time || null,
    p_location: pick.location || null,
    p_title: pick.title || null,
  });
  if (error) return { ok: false, error: error.message || "That didn't go through. Try again" };
  refresh();
  return { ok: true };
}

/** The organizer or an admin calls a plan off */
export async function cancelPlan(planId: number): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error, count } = await supabase
    .from("coordinations")
    .update({ status: "cancelled" }, { count: "exact" })
    .eq("coordination_id", planId)
    .eq("status", "open");
  if (error) return { ok: false, error: error.message };
  if (count === 0) return { ok: false, error: "Only the organizer or a group admin can cancel the plan" };
  refresh();
  return { ok: true };
}

