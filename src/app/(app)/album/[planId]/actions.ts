"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { PHOTO_BUCKET } from "@/lib/album";

export type AlbumResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): AlbumResult => ({ ok: false, error });
const refresh = (planId: number) => revalidatePath(`/album/${planId}`);

/** Database guard messages are written for people; anything else gets a generic line */
const KNOWN = ["The album opens on the day of the plan", "Only people in the plan can add to its album"];
const friendly = (message: string | undefined, fallback: string) =>
  KNOWN.find((k) => message?.includes(k)) ?? fallback;

/**
 * Photos are uploaded straight from the browser to Storage (into {plan}/{me}/, which the
 * storage policies check), so big phone photos don't pass through the server. This records them.
 */
export async function addPhotos(planId: number, paths: string[]): Promise<AlbumResult> {
  const { supabase, user } = await requireUser();
  const prefix = `${planId}/${user.id}/`;
  const clean = paths.filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"));
  if (clean.length === 0 || clean.length !== paths.length) return fail("Those photos can't be added here");

  const { error } = await supabase
    .from("plan_photos")
    .insert(clean.map((file_url) => ({ plan_id: planId, uploaded_by: user.id, file_url })));
  if (error) {
    // Don't leave files nobody can see
    await supabase.storage.from(PHOTO_BUCKET).remove(clean);
    return fail(friendly(error.message, "The photos didn't save. Try again"));
  }
  refresh(planId);
  return { ok: true };
}

export async function setCaption(planId: number, photoId: number, caption: string): Promise<AlbumResult> {
  const { supabase, user } = await requireUser();
  const text = caption.trim().slice(0, 300) || null;
  const { data, error } = await supabase
    .from("plan_photos")
    .update({ caption: text })
    .eq("photo_id", photoId)
    .eq("uploaded_by", user.id)
    .select("photo_id");
  if (error || !data?.length) return fail("The caption didn't save. Try again");
  refresh(planId);
  return { ok: true };
}

/** The person who added it or the host (RLS and the storage policy both check) */
export async function deletePhoto(planId: number, photoId: number): Promise<AlbumResult> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("plan_photos").delete().eq("photo_id", photoId).select("file_url");
  if (error || !data?.length) return fail("That photo can't be removed");
  await supabase.storage.from(PHOTO_BUCKET).remove(data.map((d) => d.file_url));
  refresh(planId);
  return { ok: true };
}

export async function addNote(planId: number, body: string): Promise<AlbumResult> {
  const { supabase, user } = await requireUser();
  const text = body.trim();
  if (!text) return fail("Write something first");
  if (text.length > 2000) return fail("Keep it under 2000 characters");
  const { error } = await supabase.from("plan_notes").insert({ plan_id: planId, author_id: user.id, body: text });
  if (error) return fail(friendly(error.message, "The note didn't save. Try again"));
  refresh(planId);
  return { ok: true };
}

export async function deleteNote(planId: number, noteId: number): Promise<AlbumResult> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("plan_notes").delete().eq("note_id", noteId).select("note_id");
  if (error || !data?.length) return fail("That note can't be removed");
  refresh(planId);
  return { ok: true };
}
