"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { sendFriendRequest } from "@/app/(app)/friends/actions";

export function AddInviterButton({
  userId,
  name,
  relation,
}: {
  userId: string;
  name: string;
  relation: "none" | "friends" | "sent" | "received";
}) {
  const [state, setState] = useState(relation);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (state === "friends" || state === "sent") {
    return (
      <>
        <span className={`sq-tag ${state === "friends" ? "sq-tag--free" : "sq-tag--soft"}`}>
          {state === "friends" ? `You and ${name} are friends` : `Request sent to ${name}`}
        </span>
        <Link href="/" className="sq-btn sq-btn--primary">
          Let&apos;s go
        </Link>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className="sq-btn sq-btn--primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await sendFriendRequest(userId);
            if (!res.ok) return setError(res.error);
            // An invite counts as their request: if they already asked you, you're friends now
            setState(res.message === "You're friends now!" ? "friends" : "sent");
          })
        }
      >
        {pending ? "Adding…" : `Add ${name}`}
      </button>
      {error && <p className="sq-muted">{error}</p>}
    </>
  );
}
