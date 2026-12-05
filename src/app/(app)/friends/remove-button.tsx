"use client";

import { useState, useTransition } from "react";
import { removeFriendship } from "./actions";

/** F5: remove a friend or take back a request, with a quick "are you sure" step */
export function RemoveButton({
  friendshipId,
  label = "Remove",
  confirmLabel = "Yes, remove",
}: {
  friendshipId: number;
  label?: string;
  confirmLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  if (!asking)
    return (
      <button type="button" className="sq-muted cursor-pointer font-semibold hover:underline" onClick={() => setAsking(true)}>
        {label}
      </button>
    );

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="sq-btn sq-btn--sm sq-btn--ghost"
        disabled={pending}
        onClick={() => start(async () => void (await removeFriendship(friendshipId)))}
      >
        {pending ? "…" : confirmLabel}
      </button>
      <button type="button" className="sq-muted cursor-pointer hover:underline" onClick={() => setAsking(false)}>
        Keep
      </button>
    </div>
  );
}
