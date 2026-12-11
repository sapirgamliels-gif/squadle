"use server";

import { requireUser } from "@/lib/auth";

/**
 * The product tour is done (finished or skipped, DECISIONS "Product tour"): saved on my own row, so it
 * doesn't come back on another device. The only thing the tour ever saves: its demo data never leaves
 * the browser.
 */
export async function completeTour(kind: "main" | "plan"): Promise<{ ok: boolean }> {
  const { supabase, user } = await requireUser();
  const column = kind === "main" ? "main_tour_completed_at" : "plan_tour_completed_at";
  const { error } = await supabase
    .from("users")
    .update({ [column]: new Date().toISOString() })
    .eq("user_id", user.id);
  if (error) console.error("Saving tour progress failed:", error.message);
  return { ok: !error };
}

/**
 * The "Take the tour" card was shown on this visit (count 1 or 2), or they took the tour from it (2):
 * after 2 it doesn't come back (DECISIONS "Product tour").
 */
export async function seeTourOffer(count: 1 | 2): Promise<{ ok: boolean }> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("users")
    .update({ tour_offer_count: count, tour_offer_seen_at: new Date().toISOString() })
    .eq("user_id", user.id);
  if (error) console.error("Saving the tour card failed:", error.message);
  return { ok: !error };
}
