"use server";

import { refresh as refreshRoute } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { Visibility } from "@/lib/types";

import { squadWords } from "@/lib/format";

export type ActionResult = { ok: true } | { ok: false; error: string };

// Messages from the database rules that are already written for people
const KNOWN = [
  "This overlaps free time you already marked",
  "Free time can't be in the past",
  "Pick who can see this free time",
  "We couldn't find that free time",
  "You can only pick your friends",
  "You can only pick your own groups",
];

export type FreeSlotInput = {
  slotId: number | null;
  date: string;
  start: string;
  end: string;
  note: string;
  visibility: Visibility;
  groupIds: number[];
  friendIds: string[];
};

/** Mark free time (SPEC 3.3): a date and time window, and exactly who can see it */
export async function saveFreeSlot(input: FreeSlotInput): Promise<ActionResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { ok: false, error: "Pick a day" };
  if (!/^\d{2}:\d{2}/.test(input.start) || !/^\d{2}:\d{2}/.test(input.end))
    return { ok: false, error: "Add a start and end time" };
  if (input.end <= input.start) return { ok: false, error: "The end time has to be after the start" };
  if (input.note.length > 200) return { ok: false, error: "Keep the note under 200 characters" };
  if (input.visibility === "custom" && input.groupIds.length + input.friendIds.length === 0)
    return { ok: false, error: "Pick who can see this free time" };

  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("save_free_slot", {
    p_slot_id: input.slotId,
    p_date: input.date,
    p_start: input.start,
    p_end: input.end,
    p_note: input.note,
    p_visibility: input.visibility,
    p_group_ids: input.groupIds,
    p_friend_ids: input.friendIds,
  });
  if (error) return { ok: false, error: squadWords(KNOWN.find((k) => error.message.includes(k)) ?? "That didn't save. Try again") };
  refreshRoute();
  return { ok: true };
}

export async function deleteFreeSlot(slotId: number): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("free_slots").delete().eq("slot_id", slotId);
  if (error) return { ok: false, error: "That didn't go through. Try again" };
  refreshRoute();
  return { ok: true };
}
