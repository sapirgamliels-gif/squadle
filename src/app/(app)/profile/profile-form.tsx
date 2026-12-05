"use client";

import { useActionState, useState } from "react";
import { updateProfile } from "./actions";
import { Avatar } from "@/components/avatar";
import { SubmitButton } from "@/components/submit-button";
import { formatPhone } from "@/lib/phone";
import { createClient } from "@/lib/supabase/client";
import { FormMessage } from "@/components/form-message";
import type { UserProfile } from "@/lib/types";

const MAX_AVATAR_BYTES = 10 * 1024 * 1024; // the avatars bucket limit
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic"];

export function ProfileForm({ profile }: { profile: UserProfile }) {
  const [state, action] = useActionState(updateProfile, undefined);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Kept after uploading, so fixing another field and saving again doesn't upload twice
  const [uploaded, setUploaded] = useState<string | null>(null);

  // The photo goes straight from the browser to Storage, then the form saves its path
  async function submit(formData: FormData) {
    setUploadError(null);
    let path = uploaded;
    if (file && !path) {
      if (file.size > MAX_AVATAR_BYTES) return setUploadError("That photo is over 10MB");
      if (!ALLOWED.includes(file.type)) return setUploadError("That file isn't a photo");
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      path = `${profile.user_id}/${Date.now()}.${ext}`;
      const { error } = await createClient()
        .storage.from("avatars")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) return setUploadError("The photo didn't upload. Try again");
      setUploaded(path);
    }
    if (path) formData.set("avatar_path", path);
    action(formData);
  }

  const shown = { ...profile, avatar_url: preview ?? (removed ? null : profile.avatar_url) };

  return (
    <form action={submit} className="space-y-4">
      <div className="flex items-center gap-4">
        <Avatar user={shown} size={72} />
        <div className="flex flex-col items-start gap-1">
          <label className="cursor-pointer font-bold text-blue hover:underline">
            Change photo
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null;
                setFile(chosen);
                setUploaded(null);
                setPreview(chosen ? URL.createObjectURL(chosen) : null);
                setRemoved(false);
              }}
            />
          </label>
          {(profile.avatar_url || preview) && !removed && (
            <button
              type="button"
              className="sq-muted cursor-pointer hover:underline"
              onClick={() => {
                setFile(null);
                setUploaded(null);
                setPreview(null);
                setRemoved(true);
              }}
            >
              Remove photo
            </button>
          )}
          <input type="hidden" name="remove_avatar" value={removed ? "on" : ""} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="sq-label">First name</span>
          <input
            name="first_name"
            defaultValue={state?.values?.first_name ?? profile.first_name}
            required
            className="sq-field"
          />
        </label>
        <label className="block">
          <span className="sq-label">Last name</span>
          <input name="last_name" defaultValue={state?.values?.last_name ?? profile.last_name} className="sq-field" />
        </label>
      </div>
      <label className="block">
        <span className="sq-label">Email</span>
        <input type="email" value={profile.email} disabled className="sq-field" />
      </label>
      <label className="block">
        <span className="sq-label">Phone</span>
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          defaultValue={state?.values?.phone ?? formatPhone(profile.phone)}
          required
          className="sq-field"
        />
      </label>

      <FormMessage error={uploadError ?? state?.error} notice={uploadError ? undefined : state?.notice} />
      <SubmitButton pendingText="Saving…">Save</SubmitButton>
    </form>
  );
}
