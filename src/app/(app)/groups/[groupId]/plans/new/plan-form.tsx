"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { FormMessage } from "@/components/form-message";
import { addDays, daysBetween } from "@/lib/plans";
import type { PlanFormState } from "@/app/(app)/plans/actions";

export function PlanForm({
  action: serverAction,
  today,
  maxEnd,
  defaults,
}: {
  action: (prev: PlanFormState, formData: FormData) => Promise<PlanFormState>;
  today: string;
  maxEnd: string;
  defaults: { start: string; end: string };
}) {
  const [state, action] = useActionState(serverAction, undefined);
  const [start, setStart] = useState(state?.values?.range_start || defaults.start);
  const [end, setEnd] = useState(state?.values?.range_end || defaults.end);

  const days = start && end && end >= start ? daysBetween(start, end) + 1 : 0;

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="sq-label">What&apos;s the plan?</span>
        <input
          name="title"
          defaultValue={state?.values?.title}
          placeholder="Beer night"
          maxLength={80}
          required
          className="sq-field"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="sq-label">From</span>
          <input
            type="date"
            name="range_start"
            value={start}
            min={today}
            max={maxEnd}
            required
            className="sq-field"
            onChange={(e) => {
              const v = e.target.value;
              setStart(v);
              // Keep the range valid while picking: move the end along if needed
              if (v && (end < v || daysBetween(v, end) > 30)) setEnd(addDays(v, Math.min(6, 30)));
            }}
          />
        </label>
        <label className="block">
          <span className="sq-label">To</span>
          <input
            type="date"
            name="range_end"
            value={end}
            min={start || today}
            max={start ? addDays(start, 30) : maxEnd}
            required
            className="sq-field"
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      <p className="sq-muted -mt-2">
        {days > 0 ? `${days} ${days === 1 ? "day" : "days"} · up to 31` : "Up to 31 days"}
      </p>
      <label className="block">
        <span className="sq-label">
          Reply by <span className="font-normal text-muted">(optional)</span>
        </span>
        <input
          type="date"
          name="respond_by"
          defaultValue={state?.values?.respond_by}
          min={today}
          max={end || undefined}
          className="sq-field"
        />
      </label>
      <FormMessage error={state?.error} />
      <SubmitButton pendingText="Starting…">Start the plan</SubmitButton>
    </form>
  );
}
