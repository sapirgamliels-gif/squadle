"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";

export type InviteResult = { ok: true; token: string } | { ok: false; error: string };

const KNOWN = [
  "They're already on Squadle",
  "Only the host can invite people",
  "This plan was cancelled",
  "Enter a full phone number, like 050-123-4567",
];

/**
 * My personal join link for someone who isn't on Squadle yet (DECISIONS), optionally also
 * inviting them to one of my plans. The same person always gets the same link.
 */
export async function createInvite(phone: string, planId?: number | null): Promise<InviteResult> {
  const normalized = normalizePhone(phone);
  if (!normalized) return { ok: false, error: "Enter a full phone number, like 050-123-4567" };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_invitation", { p_phone: normalized, p_plan_id: planId ?? null });
  if (error || typeof data !== "string")
    return { ok: false, error: KNOWN.find((k) => error?.message.includes(k)) ?? "That didn't go through. Try again" };
  // From an open plan: it now lists them under "Invited via link"
  if (planId) revalidatePath("/", "layout");
  return { ok: true, token: data };
}
