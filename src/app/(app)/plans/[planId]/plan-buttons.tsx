"use client";

import { useState, useTransition } from "react";
import { cancelPlan } from "../actions";

/** F14: a WhatsApp reminder with a link to the plan, for whoever hasn't marked yet */
export function ReminderButton({
  planId,
  title,
  names,
  respondBy,
}: {
  planId: number;
  title: string;
  names: string[];
  respondBy: string | null;
}) {
  if (names.length === 0) return null;
  const who = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and the rest`;
  return (
    <a
      className="sq-btn sq-btn--primary"
      href="#"
      onClick={(e) => {
        e.preventDefault();
        const link = `${window.location.origin}/plans/${planId}`;
        const text =
          `Hey ${who}! 👋 Mark when you're free for “${title}”` +
          (respondBy ? ` by ${respondBy}` : "") +
          `, so we can pick a time: ${link}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      }}
    >
      Send a reminder on WhatsApp
    </a>
  );
}

export function CancelPlanButton({ planId }: { planId: number }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!asking)
    return (
      <button type="button" className="sq-muted cursor-pointer font-semibold hover:underline" onClick={() => setAsking(true)}>
        Cancel this plan
      </button>
    );
  return (
    <div className="sq-card space-y-3">
      <p className="font-semibold">Call off this plan? Everyone&apos;s marks stay, but nobody can change them.</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="sq-btn sq-btn--primary flex-1"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await cancelPlan(planId);
              if (!res.ok) setError(res.error);
              else setAsking(false);
            })
          }
        >
          {pending ? "Cancelling…" : "Yes, cancel"}
        </button>
        <button type="button" className="sq-btn sq-btn--secondary flex-1" onClick={() => setAsking(false)}>
          Keep it
        </button>
      </div>
      {error && <p className="sq-muted">{error}</p>}
    </div>
  );
}
