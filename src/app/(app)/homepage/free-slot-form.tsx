"use client";

import { useState, useTransition } from "react";
import { AudiencePicker, type Audience, type GroupOption } from "@/components/audience-picker";
import { hhmm, type Ymd } from "@/lib/calendar";
import type { Person } from "@/lib/types";
import { saveFreeSlot } from "./actions";
import type { CalendarSlot } from "./types";

/** Mark or edit free time on a day, and choose exactly who can see it (SPEC 3.3) */
export function FreeSlotForm({
  date,
  slot,
  friends,
  groups,
  onDone,
}: {
  date: Ymd;
  slot?: CalendarSlot;
  friends: Person[];
  groups: GroupOption[];
  onDone: () => void;
}) {
  const [start, setStart] = useState(slot ? hhmm(slot.start_time) : "18:00");
  const [end, setEnd] = useState(slot ? hhmm(slot.end_time) : "21:00");
  const [note, setNote] = useState(slot?.note ?? "");
  const [audience, setAudience] = useState<Audience>({
    visibility: slot?.visibility ?? "all_friends",
    groupIds: slot?.group_ids ?? [],
    friendIds: slot?.friend_ids ?? [],
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startSaving] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startSaving(async () => {
          const res = await saveFreeSlot({ slotId: slot?.slot_id ?? null, date, start, end, note, ...audience });
          if (!res.ok) return setError(res.error);
          onDone();
        });
      }}
    >
      <h3 className="sq-card-title">{slot ? "Edit free time" : "Mark free time"}</h3>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="sq-label">From</span>
          <input type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} required className="sq-field !bg-white" />
        </label>
        <label className="block">
          <span className="sq-label">Until</span>
          <input type="time" step={900} value={end} onChange={(e) => setEnd(e.target.value)} required className="sq-field !bg-white" />
        </label>
      </div>
      <label className="block">
        <span className="sq-label">
          Note <span className="font-normal text-muted">(optional)</span>
        </span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="Up for drinks, a walk…"
          className="sq-field !bg-white"
        />
      </label>
      <AudiencePicker value={audience} onChange={setAudience} groups={groups} friends={friends} legend="Who can see it" />
      {error && (
        <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="sq-btn sq-btn--primary" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="sq-btn sq-btn--ghost" onClick={onDone} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}
