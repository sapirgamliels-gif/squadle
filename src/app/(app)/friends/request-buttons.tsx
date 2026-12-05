"use client";

import { useState, useTransition } from "react";
import { respondToRequest } from "./actions";

/** F4: accept or decline, right where the request shows up */
export function RequestButtons({ friendshipId, name }: { friendshipId: number; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const respond = (accept: boolean) =>
    start(async () => {
      const result = await respondToRequest(friendshipId, accept);
      if (!result.ok) setError(result.error);
    });

  return (
    <div className="flex flex-col items-start gap-1">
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
