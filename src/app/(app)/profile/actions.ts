"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";

export type ProfileState = { error?: string; notice?: string; values?: Record<string, string> } | undefined;

/** Edit profile (F2): first name, last name, phone and photo */
export async function updateProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { supabase, user } = await requireUser();

  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const values = { first_name: firstName, last_name: lastName, phone };
  if (!firstName) return { error: "Add your first name", values };
  if (!lastName) return { error: "Add your last name", values };
  const normalized = normalizePhone(phone);
  if (!normalized) return { error: "Enter a valid phone number, like 050-123-4567", values };

  const update: { first_name: string; last_name: string; phone: string; avatar_url?: string | null } = {
    first_name: firstName,
    last_name: lastName,
    phone: normalized,
  };

  // The photo was already uploaded from the browser (Vercel caps request bodies at 4.5MB),
  // into the user's own folder, which the storage policies enforce. Only accept a path there.
  const avatarPath = String(formData.get("avatar_path") ?? "");
  if (avatarPath) {
    const prefix = `${user.id}/`;
    if (!avatarPath.startsWith(prefix) || avatarPath.slice(prefix.length).includes("/"))
      return { error: "The photo didn't upload. Try again", values };
    update.avatar_url = supabase.storage.from("avatars").getPublicUrl(avatarPath).data.publicUrl;
  } else if (formData.get("remove_avatar") === "on") {
    update.avatar_url = null;
  }

  const { error } = await supabase.from("users").update(update).eq("user_id", user.id);
  if (error)
    return {
      error: error.code === "23505" ? "There's already an account with this phone number" : "That didn't save. Try again",
      values,
    };

  revalidatePath("/", "layout");
  return { notice: "Saved!" };
}
