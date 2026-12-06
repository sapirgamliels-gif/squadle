"use client";

import { useOptimistic, useState, useTransition } from "react";
import { removeFriendship, respondToRequest } from "./friend-actions";

/** Accept or decline, right where the request shows up */
export function RequestButtons({ friendshipId, name }: { friendshipId: number; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // The answer shows at once; the row moves to "Your friends" (or goes) when the server confirms
  const [answer, setAnswer] = useOptimistic<boolean | null>(null);

  const respond = (accept: boolean) =>
    start(async () => {
      setError(null);
      setAnswer(accept);
      const result = await respondToRequest(friendshipId, accept);
      if (!result.ok) setError(result.error);
    });

  if (answer !== null)
    return (
      <span className={`sq-tag ${answer ? "sq-tag--free" : "sq-tag--soft"}`} aria-live="polite">
        {answer ? "Friends ✓" : "Declined"}
      </span>
    );

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button
          type="button"
          className="sq-btn sq-btn--sm sq-btn--confirm"
          disabled={pending}
          onClick={() => respond(true)}
          aria-label={`Accept ${name}`}
        >
          Accept
        </button>
        <button
          type="button"
          className="sq-btn sq-btn--sm sq-btn--ghost"
          disabled={pending}
          onClick={() => respond(false)}
          aria-label={`Decline ${name}`}
        >
          Decline
        </button>
      </div>
      {error && <p className="sq-muted">{error}</p>}
    </div>
  );
}

/** Remove a friend or take back a request, with a quick "are you sure" step */
export function RemoveButton({
  friendshipId,
  name,
  label = "Remove",
  confirmLabel = "Yes, remove",
}: {
  friendshipId: number;
  name: string;
  label?: string;
  confirmLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  if (!asking)
    return (
      <button
        type="button"
        className="sq-muted cursor-pointer font-semibold hover:underline"
        onClick={() => setAsking(true)}
        aria-label={`${label} ${name}`}
      >
        {label}
      </button>
    );

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="sq-btn sq-btn--sm sq-btn--ghost"
        disabled={pending}
        aria-busy={pending}
        onClick={() => start(async () => void (await removeFriendship(friendshipId)))}
      >
        {confirmLabel}
      </button>
      <button type="button" className="sq-muted cursor-pointer hover:underline" onClick={() => setAsking(false)}>
        Keep
      </button>
    </div>
  );
}
