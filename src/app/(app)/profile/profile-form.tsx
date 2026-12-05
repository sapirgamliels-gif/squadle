"use client";

import { useActionState, useState } from "react";
import { updateProfile } from "./actions";
import { Avatar } from "@/components/avatar";
import { SubmitButton } from "@/components/submit-button";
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
          <label className="cursor-pointer text-sm font-semibold text-brand hover:underline">
            החלפת תמונה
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
              className="text-sm text-muted hover:underline"
              onClick={() => {
                setPreview(null);
                setRemoved(true);
              }}
            >
              הסרת תמונה
            </button>
          )}
          <input type="hidden" name="remove_avatar" value={removed ? "on" : ""} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">שם פרטי</span>
          <input name="first_name" defaultValue={state?.values?.first_name ?? profile.first_name} required className="field" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">שם משפחה</span>
          <input name="last_name" defaultValue={state?.values?.last_name ?? profile.last_name} className="field" />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">אימייל</span>
        <input type="email" value={profile.email} disabled className="field bg-background text-muted" />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">
          טלפון <span className="font-normal text-muted">(לא חובה)</span>
        </span>
        <input name="phone" type="tel" defaultValue={state?.values?.phone ?? profile.phone ?? ""} className="field" />
      </label>

      <FormMessage error={state?.error} notice={state?.notice} />
      <SubmitButton pendingText="שומרים…">שמירה</SubmitButton>
    </form>
  );
}
