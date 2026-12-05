"use client";

import { useActionState, useState } from "react";
import { updateProfile } from "./actions";
import { Avatar } from "@/components/avatar";
import { SubmitButton } from "@/components/submit-button";
import { formatPhone } from "@/lib/phone";
import { FormMessage } from "@/components/form-message";
import type { UserProfile } from "@/lib/types";

export function ProfileForm({ profile }: { profile: UserProfile }) {
  const [state, action] = useActionState(updateProfile, undefined);
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);

  const shown = { ...profile, avatar_url: preview ?? (removed ? null : profile.avatar_url) };

  return (
    <form action={action} className="space-y-4">
      <div className="flex items-center gap-4">
        <Avatar user={shown} size={72} />
        <div className="flex flex-col items-start gap-1">
          <label className="cursor-pointer font-bold text-blue hover:underline">
            Change photo
            <input
              type="file"
              name="avatar"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setPreview(file ? URL.createObjectURL(file) : null);
                setRemoved(false);
              }}
            />
          </label>
          {(profile.avatar_url || preview) && !removed && (
            <button
              type="button"
              className="sq-muted cursor-pointer hover:underline"
              onClick={() => {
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

      <FormMessage error={state?.error} notice={state?.notice} />
      <SubmitButton pendingText="Saving…">Save</SubmitButton>
    </form>
  );
}
