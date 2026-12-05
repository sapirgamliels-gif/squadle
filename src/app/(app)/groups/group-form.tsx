"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";
import { GroupImage } from "@/components/group-image";
import type { GroupFormState } from "./actions";

/** F7: name, description and photo. Used to create a group and to edit one. */
export function GroupForm({
  action: serverAction,
  group,
  submitLabel,
  pendingText,
}: {
  action: (prev: GroupFormState, formData: FormData) => Promise<GroupFormState>;
  group?: { name: string; description: string | null; image_url: string | null };
  submitLabel: string;
  pendingText: string;
}) {
  const [state, action] = useActionState(serverAction, undefined);
  const [preview, setPreview] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);

  const name = state?.values?.name ?? group?.name ?? "";
  const shownImage = preview ?? (removed ? null : (group?.image_url ?? null));

  return (
    <form action={action} className="space-y-4">
      <div className="flex items-center gap-4">
        <GroupImage group={{ name: name || "?", image_url: shownImage }} size={72} />
        <div className="flex flex-col items-start gap-1">
          <label className="cursor-pointer font-bold text-blue hover:underline">
            {shownImage ? "Change photo" : "Add a photo"}
            <input
              type="file"
              name="image"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setPreview(file ? URL.createObjectURL(file) : null);
                setRemoved(false);
              }}
            />
          </label>
          {shownImage && (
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
          <input type="hidden" name="remove_image" value={removed ? "on" : ""} />
        </div>
      </div>
      <label className="block">
        <span className="sq-label">Group name</span>
        <input
          name="name"
          defaultValue={name}
          placeholder="Thursday beers"
          maxLength={60}
          required
          className="sq-field"
        />
      </label>
      <label className="block">
        <span className="sq-label">
          Description <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea
          name="description"
          defaultValue={state?.values?.description ?? group?.description ?? ""}
          placeholder="What's this squad about?"
          maxLength={300}
          rows={3}
          className="sq-field resize-none"
        />
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText={pendingText}>{submitLabel}</SubmitButton>
    </form>
  );
}
