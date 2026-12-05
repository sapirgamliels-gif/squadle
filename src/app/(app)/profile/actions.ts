"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export type ProfileState = { error?: string; notice?: string; values?: Record<string, string> } | undefined;

const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic"];

/** עריכת פרופיל (F2): שם פרטי, שם משפחה, טלפון ותמונת פרופיל */
export async function updateProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { supabase, user } = await requireUser();

  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const values = { first_name: firstName, last_name: lastName, phone };
  if (!firstName) return { error: "צריך למלא שם פרטי", values };
  if (phone && !/^[+\d][\d\s-]{6,19}$/.test(phone)) return { error: "מספר הטלפון לא תקין", values };

  const update: { first_name: string; last_name: string; phone: string | null; avatar_url?: string | null } = {
    first_name: firstName,
    last_name: lastName,
    phone: phone || null,
  };

  const avatar = formData.get("avatar");
  if (avatar instanceof File && avatar.size > 0) {
    if (avatar.size > MAX_AVATAR_BYTES) return { error: "התמונה גדולה מ-10MB", values };
    if (!ALLOWED.includes(avatar.type)) return { error: "אפשר להעלות רק קובץ תמונה", values };

    const ext = avatar.name.split(".").pop()?.toLowerCase() || "jpg";
    // התיקייה הראשונה בנתיב היא user_id — כך מדיניות האחסון מתירה כתיבה רק לבעלים
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, avatar, { contentType: avatar.type, upsert: false });
    if (uploadError) return { error: "העלאת התמונה נכשלה", values };

    update.avatar_url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  } else if (formData.get("remove_avatar") === "on") {
    update.avatar_url = null;
  }

  const { error } = await supabase.from("users").update(update).eq("user_id", user.id);
  if (error) return { error: "השמירה נכשלה. נסו שוב", values };

  revalidatePath("/", "layout");
  return { notice: "הפרופיל נשמר" };
}
