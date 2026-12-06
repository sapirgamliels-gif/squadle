import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasStarted, nowIL } from "@/lib/calendar";
import type { Person } from "@/lib/types";

const PERSON = "user_id, first_name, last_name, avatar_url";
export const PHOTO_BUCKET = "plan-photos";
/** Signed links to private photos last an hour; the page is rendered fresh on each visit */
const SIGNED_FOR = 60 * 60;

/**
 * Why the album can't be used yet, or "open" (DECISIONS: opens when the plan starts, its date
 * and time, or the start of its day without a time; none for cancelled or undated plans).
 * The database checks the same rule (private.album_is_open).
 */
export type AlbumState = "open" | "no-date" | "not-yet" | "cancelled";

export function albumState(
  plan: { status: string; plan_date: string | null; start_time: string | null },
  now = nowIL(),
): AlbumState {
  if (plan.status === "cancelled") return "cancelled";
  if (!plan.plan_date) return "no-date";
  return hasStarted(plan.plan_date, plan.start_time, now) ? "open" : "not-yet";
}

export type AlbumPhoto = {
  photo_id: number;
  url: string | null;
  caption: string | null;
  uploaded_at: string;
  uploader: Person;
  canDelete: boolean;
  canEdit: boolean;
};

export type AlbumNote = {
  note_id: number;
  body: string;
  created_at: string;
  author: Person;
  canDelete: boolean;
};

type PhotoRow = { photo_id: number; file_url: string; caption: string | null; uploaded_at: string; uploader: Person };
type NoteRow = { note_id: number; body: string; created_at: string; author: Person };

/** The photos and notes of a plan's album. RLS returns them only to confirmed participants. */
export async function getAlbum(supabase: SupabaseClient, planId: number, me: string, isHost: boolean) {
  const [{ data: photos }, { data: notes }] = await Promise.all([
    supabase
      .from("plan_photos")
      .select(`photo_id, file_url, caption, uploaded_at, uploader:users!plan_photos_uploaded_by_fkey(${PERSON})`)
      .eq("plan_id", planId)
      .order("uploaded_at", { ascending: false })
      .returns<PhotoRow[]>(),
    supabase
      .from("plan_notes")
      .select(`note_id, body, created_at, author:users!plan_notes_author_id_fkey(${PERSON})`)
      .eq("plan_id", planId)
      .order("created_at")
      .returns<NoteRow[]>(),
  ]);

  const urls = await signPaths(supabase, (photos ?? []).map((p) => p.file_url));
  return {
    photos: (photos ?? []).map<AlbumPhoto>((p) => ({
      photo_id: p.photo_id,
      url: urls.get(p.file_url) ?? null,
      caption: p.caption,
      uploaded_at: p.uploaded_at,
      uploader: p.uploader,
      canDelete: isHost || p.uploader.user_id === me,
      canEdit: p.uploader.user_id === me,
    })),
    notes: (notes ?? []).map<AlbumNote>((n) => ({ ...n, canDelete: isHost || n.author.user_id === me })),
  };
}

/** Short-lived links to files in the private bucket (storage policies check access) */
export async function signPaths(supabase: SupabaseClient, paths: string[]) {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_FOR);
  for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  return out;
}
