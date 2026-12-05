"use client";

import { useState, useTransition } from "react";
import { joinGroup } from "@/app/(app)/groups/actions";

export function JoinButton({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="sq-btn sq-btn--primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await joinGroup(token);
            if (res && !res.ok) setError(res.error);
          })
        }
      >
        {pending ? "Joining…" : "Join the group"}
      </button>
      {error && <p className="sq-muted">{error}</p>}
    </>
  );
}
