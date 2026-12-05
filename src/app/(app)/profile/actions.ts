"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";

export type ProfileState = { error?: string; notice?: string; values?: Record<string, string> } | undefined;

const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic"];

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

  const avatar = formData.get("avatar");
  if (avatar instanceof File && avatar.size > 0) {
    if (avatar.size > MAX_AVATAR_BYTES) return { error: "That photo is over 10MB", values };
    if (!ALLOWED.includes(avatar.type)) return { error: "That file isn't a photo", values };

    const ext = avatar.name.split(".").pop()?.toLowerCase() || "jpg";
    // The first folder in the path is the user id, so storage policies only let the owner write here
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, avatar, { contentType: avatar.type, upsert: false });
    if (uploadError) return { error: "The photo didn't upload. Try again", values };

    update.avatar_url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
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
