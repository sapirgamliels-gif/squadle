"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export type GroupFormState = { error?: string; values?: Record<string, string> } | undefined;
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic"];

function refresh() {
  revalidatePath("/", "layout");
}

/** Reads and checks the group form. The photo goes to the uploader's own storage folder. */
async function readGroupForm(formData: FormData) {
  const { supabase, user } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const values = { name, description };

  if (!name) return { error: "Give the group a name", values } as const;
  if (name.length > 60) return { error: "Keep the name under 60 characters", values } as const;
  if (description.length > 300) return { error: "Keep the description under 300 characters", values } as const;

  let imageUrl: string | null | undefined; // undefined = leave as is
  const image = formData.get("image");
  if (image instanceof File && image.size > 0) {
    if (image.size > MAX_IMAGE_BYTES) return { error: "That photo is over 10MB", values } as const;
    if (!ALLOWED.includes(image.type)) return { error: "That file isn't a photo", values } as const;
    const ext = image.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/groups/${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from("avatars")
      .upload(path, image, { contentType: image.type, upsert: false });
    if (error) return { error: "The photo didn't upload. Try again", values } as const;
    imageUrl = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  } else if (formData.get("remove_image") === "on") {
    imageUrl = null;
  }

  return { supabase, name, description, imageUrl, values } as const;
}

/** F7: create a group. You become its admin. */
export async function createGroup(_prev: GroupFormState, formData: FormData): Promise<GroupFormState> {
  const form = await readGroupForm(formData);
  if ("error" in form) return { error: form.error, values: form.values };

  const { data, error } = await form.supabase.rpc("create_group", {
    p_name: form.name,
    p_description: form.description || null,
    p_image_url: form.imageUrl ?? null,
  });
  if (error || !data) return { error: "That didn't save. Try again", values: form.values };

  refresh();
  redirect(`/groups/${data}?tab=members&new=1`);
}

/** Admins edit the group's name, description and photo */
export async function updateGroup(
  groupId: number,
  _prev: GroupFormState,
  formData: FormData,
): Promise<GroupFormState> {
  const form = await readGroupForm(formData);
  if ("error" in form) return { error: form.error, values: form.values };

  const update: { name: string; description: string | null; image_url?: string | null } = {
    name: form.name,
    description: form.description || null,
  };
  if (form.imageUrl !== undefined) update.image_url = form.imageUrl;

  const { error, count } = await form.supabase
    .from("friend_groups")
    .update(update, { count: "exact" })
    .eq("group_id", groupId);
  if (error || count === 0) return { error: "Only group admins can edit the group", values: form.values };

  refresh();
  redirect(`/groups/${groupId}`);
}

/** F8: an admin adds a friend to the group */
export async function addMember(groupId: number, userId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("group_members").insert({ group_id: groupId, user_id: userId });
  if (error) {
    if (error.code === "23505") return { ok: true, message: "Already in the group" };
    return { ok: false, error: "Only admins can add people, and only their friends" };
  }
  refresh();
  return { ok: true };
}

/** F10: an admin removes someone */
export async function removeMember(groupId: number, userId: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error, count } = await supabase
    .from("group_members")
    .delete({ count: "exact" })
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) return { ok: false, error: error.message || "That didn't go through. Try again" };
  if (count === 0) return { ok: false, error: "Only group admins can remove people" };
  refresh();
  return { ok: true };
}

/** Admins make someone an admin, or a member again */
export async function setRole(groupId: number, userId: string, role: "admin" | "member"): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { error, count } = await supabase
    .from("group_members")
    .update({ role }, { count: "exact" })
    .eq("group_id", groupId)
    .eq("user_id", userId);
  if (error) return { ok: false, error: error.message || "That didn't go through. Try again" };
  if (count === 0) return { ok: false, error: "Only group admins can change roles" };
  refresh();
  return { ok: true };
}

/** F10: leave a group. The last admin has to hand over first; the last member takes the group with them. */
export async function leaveGroup(groupId: number): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", groupId)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: error.message || "That didn't go through. Try again" };
  refresh();
  redirect("/groups");
}

/** F8: turn off the old join link and make a new one */
export async function resetInviteLink(groupId: number): Promise<ActionResult & { token?: string }> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("reset_group_invite", { p_group_id: groupId });
  if (error || !data) return { ok: false, error: "Only group admins can reset the link" };
  return { ok: true, token: data as string };
}

/** F8: join through a link */
export async function joinGroup(token: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("join_group", { p_token: token });
  if (error || !data) return { ok: false, error: error?.message || "This join link doesn't work anymore" };
  refresh();
  redirect(`/groups/${data}`);
}
