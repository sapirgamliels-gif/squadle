"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Overlay } from "@/components/overlay";
import { Avatar } from "@/components/avatar";
import type { GroupOption } from "@/components/audience-picker";
import { dayLabel, hhmm, minutes, type Ymd } from "@/lib/calendar";
import { fullName, shortName } from "@/lib/format";
import type { OverlapWindow } from "@/lib/overlap";
import type { Person } from "@/lib/types";
import { deleteFreeSlot } from "./actions";
import { FreeSlotForm } from "./free-slot-form";
import { planLine } from "./plan-line";
import type { PlanFormStart } from "./plan-form";
import type { CalendarPlan, CalendarSlot } from "./types";

type Day = { mine: CalendarSlot[]; friends: CalendarSlot[]; plans: CalendarPlan[]; windows: OverlapWindow[] };


/** A day's details and actions (SPEC 2.2: clicking a day opens the day's details and creation actions) */
export function DayPanel({
  date,
  today,
  friends,
  groups,
  day,
  onClose,
  planHref,
  onMakePlan,
}: {
  date: Ymd;
  today: Ymd;
  friends: Person[];
  groups: GroupOption[];
  day: Day;
  onClose: () => void;
  planHref: (id: number) => string;
  onMakePlan: (start: PlanFormStart) => void;
}) {
  const [editing, setEditing] = useState<CalendarSlot | "new" | null>(null);
  const past = date < today;
  const person = new Map(friends.map((f) => [f.user_id, f]));
  const iAmFree = (w: OverlapWindow) =>
    day.mine.some((s) => minutes(s.start_time) < minutes(w.end) && minutes(s.end_time) > minutes(w.start));

  return (
    <Overlay title={dayLabel(date)} onClose={onClose}>
      {editing ? (
        <FreeSlotForm
          date={date}
          slot={editing === "new" ? undefined : editing}
          friends={friends}
          groups={groups}
          onDone={() => setEditing(null)}
        />
      ) : (
        <div className="space-y-5">
          {/* Plans on this day */}
          {day.plans.length > 0 && (
            <section>
              <h3 className="sq-card-title mb-2">Plans</h3>
              <ul className="space-y-2">
                {day.plans.map((p) => (
                  <li key={p.plan_id}>
                    <Link
                      href={planHref(p.plan_id)}
                      scroll={false}
                      className={`sq-card flex items-center justify-between gap-3 !py-3 ${p.status === "cancelled" ? "opacity-50" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className={`block truncate font-bold ${p.status === "cancelled" ? "line-through" : ""}`}>{p.title}</span>
                        <span className="sq-muted">{planLine(p)}</span>
                      </span>
                      <span aria-hidden="true" className="text-xl">›</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* When 2+ of the selected friends are free together */}
          {day.windows.length > 0 && (
            <section>
              <h3 className="sq-card-title mb-2">Free together</h3>
              <ul className="space-y-2">
                {day.windows.map((w) => (
                  <li key={w.start} className="sq-card !bg-[#D7F5EA] !py-3">
                    <p className="font-bold">
                      {w.start}–{w.end}
                      {iAmFree(w) && <span className="sq-tag sq-tag--free ml-2 align-middle">You too</span>}
                    </p>
                    {!past && (
                      <button
                        type="button"
                        className="float-right font-semibold text-blue hover:underline"
                        onClick={() => onMakePlan({ date, time: w.start, friendIds: w.people })}
                      >
                        Plan with them
                      </button>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {w.people.map((id) => {
                        const p = person.get(id);
                        return p ? (
                          <span key={id} className="flex items-center gap-1.5 rounded-full bg-white py-0.5 pl-0.5 pr-2.5 text-[14px] font-semibold">
                            <Avatar user={p} size={22} /> {shortName(p)}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* My free time */}
          <section>
            <h3 className="sq-card-title mb-2">Your free time</h3>
            {day.mine.length === 0 ? (
              <p className="sq-muted">{past ? "You didn't mark free time on this day." : "You haven't marked free time on this day."}</p>
            ) : (
              <ul className="space-y-2">
                {day.mine.map((s) => (
                  <MySlot key={s.slot_id} slot={s} groups={groups} friends={friends} past={past} onEdit={() => setEditing(s)} />
                ))}
              </ul>
            )}
            {!past && (
              <button type="button" className="sq-btn sq-btn--primary mt-3" onClick={() => setEditing("new")}>
                Mark free time
              </button>
            )}
          </section>

          {/* Friends' free time I can see */}
          <section>
            <h3 className="sq-card-title mb-2">Friends free</h3>
            {day.friends.length === 0 ? (
              <p className="sq-muted">No friends shared free time on this day.</p>
            ) : (
              <ul className="sq-card !py-1">
                {day.friends.map((s) => {
                  const p = person.get(s.owner_id);
                  if (!p) return null;
                  return (
                    <li key={s.slot_id} className="flex items-center gap-3 py-2">
                      <Avatar user={p} size={36} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{fullName(p)}</p>
                        <p className="sq-muted truncate">
                          {hhmm(s.start_time)}–{hhmm(s.end_time)}
                          {s.note && ` · ${s.note}`}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {!past && (
            <button type="button" className="sq-btn sq-btn--secondary" onClick={() => onMakePlan({ date })}>
              Make a plan on this day
            </button>
          )}
        </div>
      )}
    </Overlay>
  );
}

function audienceLine(slot: CalendarSlot, groups: GroupOption[], friends: Person[]) {
  if (slot.visibility === "all_friends") return "All friends";
  const names = [
    ...groups.filter((g) => slot.group_ids.includes(g.group_id)).map((g) => g.name),
    ...friends.filter((f) => slot.friend_ids.includes(f.user_id)).map((f) => shortName(f)),
  ];
  return names.join(", ") || "No one";
}

function MySlot({
  slot,
  groups,
  friends,
  past,
  onEdit,
}: {
  slot: CalendarSlot;
  groups: GroupOption[];
  friends: Person[];
  past: boolean;
  onEdit: () => void;
}) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  return (
    <li className="sq-card !py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">
            {hhmm(slot.start_time)}–{hhmm(slot.end_time)}
          </p>
          {slot.note && <p className="truncate">{slot.note}</p>}
          <p className="sq-muted truncate">Seen by: {audienceLine(slot, groups, friends)}</p>
        </div>
        {!past && !asking && (
          <div className="flex shrink-0 gap-3 font-semibold">
            <button type="button" className="text-blue hover:underline" onClick={onEdit}>
              Edit
            </button>
            <button type="button" className="sq-muted hover:underline" onClick={() => setAsking(true)}>
              Delete
            </button>
          </div>
        )}
      </div>
      {asking && (
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            className="sq-btn sq-btn--sm sq-btn--ghost"
            disabled={pending}
            aria-busy={pending}
            onClick={() => start(async () => void (await deleteFreeSlot(slot.slot_id)))}
          >
            Yes, delete
          </button>
          <button type="button" className="sq-muted hover:underline" onClick={() => setAsking(false)}>
            Keep
          </button>
        </div>
      )}
    </li>
  );
}
