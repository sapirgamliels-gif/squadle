"use client";

import { useBusy } from "@/lib/use-busy";
import { useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import type { AlbumNote, AlbumPhoto } from "@/lib/album";
import { formatDate, fullName, shortName } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { addNote, addPhotos, deleteNote, deletePhoto, setCaption, type AlbumResult } from "./actions";

const MAX_BYTES = 15 * 1024 * 1024; // the plan-photos bucket limit
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic"];

export function AlbumView({
  planId,
  me,
  photos,
  notes,
}: {
  planId: number;
  me: string;
  photos: AlbumPhoto[];
  notes: AlbumNote[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const open = photos.find((p) => p.photo_id === openId) ?? null;

  const busy = useBusy();
  const run = (action: () => Promise<AlbumResult>, after?: () => void) => {
    const done = busy.begin();
    start(async () => {
      setError(null);
      try {
        const res = await action();
        if (!res.ok) return setError(res.error);
        after?.();
      } finally {
        done();
      }
    });
  };

  async function upload(files: File[]) {
    setError(null);
    const bad = files.find((f) => !TYPES.includes(f.type) || f.size > MAX_BYTES);
    if (bad) return setError(bad.size > MAX_BYTES ? `"${bad.name}" is over 15MB` : `"${bad.name}" isn't a photo`);

    // Straight from the browser to Storage, into my own folder of this plan
    const supabase = createClient();
    const paths: string[] = [];
    setUploading(files.length);
    for (const file of files) {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${planId}/${me}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("plan-photos").upload(path, file, { contentType: file.type });
      if (upErr) {
        setUploading(null);
        if (paths.length) await supabase.storage.from("plan-photos").remove(paths);
        return setError("A photo didn't upload. Try again");
      }
      paths.push(path);
    }
    const res = await addPhotos(planId, paths);
    setUploading(null);
    if (!res.ok) setError(res.error);
  }

  return (
    <div className="space-y-6" onClickCapture={busy.capture} onSubmitCapture={busy.capture}>
      {error && (
        <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
          {error}
        </p>
      )}

      {/* Photos */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="sq-section">Photos {photos.length > 0 && <span className="text-muted">({photos.length})</span>}</h2>
          <button
            type="button"
            className="sq-btn sq-btn--primary !w-auto !px-5 !py-2.5 !text-[15px]"
            disabled={uploading !== null}
            aria-busy={uploading !== null}
            onClick={() => fileInput.current?.click()}
          >
            {uploading !== null ? `Uploading ${uploading}…` : "Add photos"}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept={TYPES.join(",")}
            multiple
            hidden
            data-testid="photo-input"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) void upload(files);
            }}
          />
        </div>
        {photos.length === 0 ? (
          <p className="sq-card text-muted">No photos yet. Be the first to add some!</p>
        ) : (
          <ul className="grid grid-cols-3 gap-1.5 md:grid-cols-4 md:gap-2">
            {photos.map((p) => (
              <li key={p.photo_id}>
                <button
                  type="button"
                  onClick={() => setOpenId(p.photo_id)}
                  className="block aspect-square w-full overflow-hidden rounded-xl bg-lavender"
                  aria-label={p.caption ? `Photo: ${p.caption}` : `Photo by ${shortName(p.uploader)}`}
                >
                  {p.url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.url} alt="" loading="lazy" className="size-full object-cover" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Notes */}
      <section>
        <h2 className="sq-section mb-3">Notes</h2>
        {notes.length > 0 && (
          <ul className="mb-3 space-y-2">
            {notes.map((n) => (
              <li key={n.note_id} className="sq-card flex gap-3 !py-3.5">
                <Avatar user={n.author} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-2">
                    <span className="font-bold">{n.author.user_id === me ? "You" : fullName(n.author)}</span>
                    <span className="sq-muted">{formatDate(n.created_at)}</span>
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words">{n.body}</p>
                </div>
                {n.canDelete && (
                  <button
                    type="button"
                    className="sq-muted self-start font-semibold hover:underline"
                    disabled={pending}
                    onClick={() => run(() => deleteNote(planId, n.note_id))}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <NoteForm onAdd={(body, done) => run(() => addNote(planId, body), done)} pending={pending} first={notes.length === 0} />
      </section>

      {open && (
        <PhotoViewer
          photo={open}
          me={me}
          pending={pending}
          onClose={() => setOpenId(null)}
          onCaption={(text) => run(() => setCaption(planId, open.photo_id, text))}
          onDelete={() => run(() => deletePhoto(planId, open.photo_id), () => setOpenId(null))}
          error={error}
        />
      )}
    </div>
  );
}

function NoteForm({ onAdd, pending, first }: { onAdd: (body: string, done: () => void) => void; pending: boolean; first: boolean }) {
  const [body, setBody] = useState("");
  return (
    <form
      className="sq-card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(body, () => setBody(""));
      }}
    >
      <label htmlFor="note" className="sr-only">
        Write a note
      </label>
      <textarea
        id="note"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder={first ? "What made this one great? Start the story…" : "Add to the story…"}
        className="w-full resize-y rounded-2xl bg-sky px-4 py-3 outline-none focus:ring-2 focus:ring-blue"
      />
      <button type="submit" className="sq-btn sq-btn--secondary" disabled={pending || !body.trim()}>
        Add note
      </button>
    </form>
  );
}

function PhotoViewer({
  photo,
  me,
  pending,
  error,
  onClose,
  onCaption,
  onDelete,
}: {
  photo: AlbumPhoto;
  me: string;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onCaption: (text: string) => void;
  onDelete: () => void;
}) {
  const [caption, setCaptionText] = useState(photo.caption ?? "");
  const [confirming, setConfirming] = useState(false);
  const who = photo.uploader.user_id === me ? "You" : fullName(photo.uploader);

  return (
    <Overlay title="Photo" onClose={onClose}>
      <div className="space-y-4">
        {photo.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.url} alt={photo.caption ?? ""} className="max-h-[60vh] w-full rounded-2xl bg-navy object-contain" />
        )}
        <p className="flex items-center gap-2">
          <Avatar user={photo.uploader} size={28} />
          <span className="font-semibold">{who}</span>
          <span className="sq-muted">{formatDate(photo.uploaded_at)}</span>
        </p>

        {photo.canEdit ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onCaption(caption);
            }}
          >
            <label htmlFor="caption" className="sr-only">
              Caption
            </label>
            <input
              id="caption"
              value={caption}
              onChange={(e) => setCaptionText(e.target.value)}
              maxLength={300}
              placeholder="Add a caption"
              className="min-w-0 flex-1 rounded-full bg-sky px-4 py-2.5 outline-none focus:ring-2 focus:ring-blue"
            />
            <button
              type="submit"
              className="sq-btn sq-btn--secondary !w-auto !px-5 !py-2.5 !text-[15px]"
              disabled={pending || caption.trim() === (photo.caption ?? "")}
            >
              Save
            </button>
          </form>
        ) : (
          photo.caption && <p className="whitespace-pre-wrap break-words">{photo.caption}</p>
        )}

        {error && (
          <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
            {error}
          </p>
        )}

        {photo.canDelete &&
          (confirming ? (
            <div className="flex gap-2">
              <button type="button" className="sq-btn sq-btn--secondary" onClick={() => setConfirming(false)}>
                Keep it
              </button>
              <button type="button" className="sq-btn !bg-pink text-white" disabled={pending} onClick={onDelete}>
                Remove photo
              </button>
            </div>
          ) : (
            <button type="button" className="sq-muted font-semibold hover:underline" onClick={() => setConfirming(true)}>
              Remove this photo
            </button>
          ))}
      </div>
    </Overlay>
  );
}
