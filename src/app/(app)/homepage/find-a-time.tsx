"use client";

import { useMemo, useState } from "react";
import { Avatar } from "@/components/avatar";
import { colorForId } from "@/lib/brand";
import { fromMinutes, hhmm, minutes, todayIL } from "@/lib/calendar";
import { overlapWindows, type OverlapWindow } from "@/lib/overlap";
import type { Availability, PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import { addAvailability, pickTime, removeAvailability, type PlanResult } from "./plan-actions";

type Run = (a: () => Promise<PlanResult>, after?: () => void) => void;
type Option = OverlapWindow & { date: string };

const ALL_DAY = { start: "00:00", end: "24:00" };
const isAllDay = (start: string, end: string) => hhmm(start) === "00:00" && hhmm(end) === "24:00";
const range = (start: string, end: string) => (isAllDay(start, end) ? "All day" : `${hhmm(start)}–${hhmm(end)}`);
/** "Fri 12 Dec" */
const shortDay = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

/**
 * DECISIONS "Finding a time": everyone in the plan marks when they're free; the plan shows
 * everyone's marks on a timeline with the overlap highlighted, the best options and who
 * hasn't marked; the host picks the date and exact start time with one tap.
 */
export function FindATime({
  plan,
  me,
  pending,
  run,
  onSetDirectly,
}: {
  plan: PlanDetail;
  me: string;
  pending: boolean;
  run: Run;
  onSetDirectly: () => void;
}) {
  // Everyone in the plan right now: the host, confirmed and invited people
  const members = useMemo(() => {
    const byId = new Map<string, Person>();
    for (const p of [...plan.confirmed, ...plan.invited]) byId.set(p.user_id, p);
    return byId;
  }, [plan.confirmed, plan.invited]);

  // Only marks of people still in the plan count
  const marks = useMemo(() => plan.availability.filter((a) => members.has(a.user_id)), [plan.availability, members]);
  const dates = useMemo(() => [...new Set(marks.map((m) => m.avail_date))].sort(), [marks]);

  const options = useMemo(() => {
    const everyone = new Set(members.keys());
    const all: Option[] = [];
    for (const date of dates) {
      const day = marks
        .filter((m) => m.avail_date === date)
        .map((m) => ({ owner_id: m.user_id, slot_date: date, start_time: m.start_time, end_time: m.end_time }));
      for (const w of overlapWindows(day, everyone, 1)) all.push({ ...w, date });
    }
    return all;
  }, [dates, marks, members]);

  const best = useMemo(() => {
    const top = Math.max(0, ...options.map((o) => o.people.length));
    const pool = options.filter((o) => o.people.length >= Math.min(2, top));
    return pool
      .sort(
        (a, b) =>
          b.people.length - a.people.length ||
          minutes(b.end) - minutes(b.start) - (minutes(a.end) - minutes(a.start)) ||
          a.date.localeCompare(b.date) ||
          a.start.localeCompare(b.start),
      )
      .slice(0, 3);
  }, [options]);

  const marked = new Set(marks.map((m) => m.user_id));
  const notYet = [...members.values()].filter((p) => !marked.has(p.user_id));
  const total = members.size;

  return (
    <section className="space-y-4" aria-labelledby="find-a-time">
      <div>
        <h3 id="find-a-time" className="sq-card-title">Find a time</h3>
        <p className="sq-muted">
          {plan.isHost
            ? "Everyone marks when they're free. Then you pick the time."
            : `Mark when you're free. ${plan.host.first_name} picks the time.`}
        </p>
      </div>

      {best.length > 0 && (
        <div className="space-y-2">
          <p className="font-bold">Best options</p>
          <ul className="space-y-2">
            {best.map((o) => (
              <BestOption key={`${o.date}-${o.start}`} option={o} total={total} members={members} isHost={plan.isHost} planId={plan.plan_id} pending={pending} run={run} />
            ))}
          </ul>
        </div>
      )}

      {dates.length > 0 && (
        <div className="space-y-3" aria-label="Everyone's free time">
          {dates.map((date) => (
            <DayTimeline
              key={date}
              date={date}
              marks={marks.filter((m) => m.avail_date === date)}
              windows={options.filter((o) => o.date === date)}
              members={members}
              total={total}
              me={me}
            />
          ))}
        </div>
      )}

      {notYet.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="sq-muted font-semibold">Haven&apos;t marked yet:</span>
          {notYet.map((p) => (
            <span key={p.user_id} className="flex items-center gap-1 rounded-full bg-white py-0.5 pr-2.5 pl-0.5 text-[14px] font-semibold">
              <Avatar user={p} size={22} />
              {p.user_id === me ? "You" : p.first_name}
            </span>
          ))}
        </div>
      )}

      <MyMarks plan={plan} me={me} pending={pending} run={run} />

      {plan.isHost && (
        <button type="button" className="sq-muted font-semibold hover:underline" onClick={onSetDirectly}>
          Or set the date yourself
        </button>
      )}
    </section>
  );
}

function BestOption({
  option,
  total,
  members,
  isHost,
  planId,
  pending,
  run,
}: {
  option: Option;
  total: number;
  members: Map<string, Person>;
  isHost: boolean;
  planId: number;
  pending: boolean;
  run: Run;
}) {
  const [picking, setPicking] = useState(false);
  // The last start that still leaves time in the window (and never 24:00)
  const latest = fromMinutes(Math.min(minutes(option.end) - 15, 23 * 60 + 45));
  const [time, setTime] = useState(option.start === "00:00" && option.end === "24:00" ? "19:00" : option.start);
  const inside = time >= option.start && time <= latest;
  const people = option.people.map((id) => members.get(id)).filter((p): p is Person => !!p);

  return (
    <li className="rounded-2xl bg-white p-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-bold">
            {shortDay(option.date)} · {range(option.start, option.end)}
          </p>
          <p className="sq-muted">
            {option.people.length} of {total} free: {people.map((p) => p.first_name).join(", ")}
          </p>
        </div>
        {isHost && !picking && (
          <button type="button" className="sq-btn sq-btn--sm sq-btn--primary" onClick={() => setPicking(true)}>
            Pick
          </button>
        )}
      </div>
      {picking && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-sky pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (inside) run(() => pickTime(planId, option.date, time));
          }}
        >
          <label className="block">
            <span className="sq-label">Starts at</span>
            <input
              type="time"
              step={900}
              min={option.start}
              max={latest}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="sq-field !w-36"
              required
            />
          </label>
          <button type="submit" className="sq-btn sq-btn--sm sq-btn--confirm" disabled={pending || !inside}>
            Set {shortDay(option.date)}, {time}
          </button>
          <button type="button" className="sq-muted px-2 py-2 font-semibold hover:underline" onClick={() => setPicking(false)}>
            Cancel
          </button>
          {!inside && <p className="sq-muted w-full">Pick a time between {option.start} and {latest}.</p>}
        </form>
      )}
    </li>
  );
}

/** One day: a row per person over a shared time axis, and an "everyone" row with the overlap */
function DayTimeline({
  date,
  marks,
  windows,
  members,
  total,
  me,
}: {
  date: string;
  marks: Availability[];
  windows: OverlapWindow[];
  members: Map<string, Person>;
  total: number;
  me: string;
}) {
  // The day's axis: from the earliest start to the latest end, whole hours, at least 4 hours
  let from = Math.floor(Math.min(...marks.map((m) => minutes(m.start_time))) / 60);
  let to = Math.ceil(Math.max(...marks.map((m) => minutes(m.end_time))) / 60);
  if (to - from < 4) {
    to = Math.min(24, from + 4);
    from = Math.max(0, to - 4);
  }
  const span = (to - from) * 60;
  const pos = (t: string) => ((minutes(t) - from * 60) / span) * 100;
  const step = to - from <= 8 ? 1 : to - from <= 16 ? 2 : 4;
  const ticks = [];
  for (let h = from; h <= to; h += step) ticks.push(h);
  const top = Math.max(0, ...windows.map((w) => w.people.length));

  const people = [...new Set(marks.map((m) => m.user_id))]
    .map((id) => members.get(id))
    .filter((p): p is Person => !!p)
    .sort((a, b) => (a.user_id === me ? -1 : b.user_id === me ? 1 : a.first_name.localeCompare(b.first_name)));

  return (
    <div className="sq-card space-y-1.5 !p-3">
      <p className="font-bold">{shortDay(date)}</p>
      {/* Time axis */}
      <div className="flex items-end gap-2">
        <span className="w-16 shrink-0" />
        <div className="relative h-4 flex-1">
          {ticks.map((h) => (
            <span
              key={h}
              className="absolute -translate-x-1/2 text-[11px] font-semibold text-muted first:translate-x-0 last:-translate-x-full"
              style={{ left: `${((h - from) / (to - from)) * 100}%` }}
            >
              {String(h % 24).padStart(2, "0")}
            </span>
          ))}
        </div>
      </div>
      {/* Everyone: how many are free when; the best moments ringed */}
      <div className="flex items-center gap-2">
        <span className="w-16 shrink-0 text-[13px] font-bold">Together</span>
        <Track label={`Overlap on ${shortDay(date)}`}>
          {windows.map((w) => (
            <span
              key={w.start}
              title={`${range(w.start, w.end)}: ${w.people.length} of ${total} free`}
              className={`absolute inset-y-0 flex items-center justify-center text-[12px] font-bold ${
                w.people.length === top && top > 1 ? "ring-2 ring-inset ring-navy" : ""
              }`}
              style={{
                left: `${pos(w.start)}%`,
                width: `${pos(w.end) - pos(w.start)}%`,
                background: `rgba(18, 184, 134, ${0.25 + 0.75 * (w.people.length / Math.max(total, 1))})`,
              }}
            >
              {w.people.length}
            </span>
          ))}
        </Track>
      </div>
      {people.map((p) => {
        const color = colorForId(p.user_id);
        return (
          <div key={p.user_id} className="flex items-center gap-2">
            <span className="flex w-16 shrink-0 items-center gap-1 text-[13px] font-semibold">
              <Avatar user={p} size={18} />
              <span className="truncate">{p.user_id === me ? "You" : p.first_name}</span>
            </span>
            <Track label={`${p.first_name}'s free time`}>
              {marks
                .filter((m) => m.user_id === p.user_id)
                .map((m) => (
                  <span
                    key={m.availability_id}
                    title={range(m.start_time, m.end_time)}
                    className="absolute inset-y-1 rounded-md"
                    style={{ left: `${pos(m.start_time)}%`, width: `${pos(m.end_time) - pos(m.start_time)}%`, background: color.bg }}
                  />
                ))}
            </Track>
          </div>
        );
      })}
    </div>
  );
}

function Track({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="relative h-7 flex-1 overflow-hidden rounded-lg bg-sky" aria-label={label}>
      {children}
    </div>
  );
}

/** My marks: add a window or the whole day, take my free time from the calendar, remove */
function MyMarks({ plan, me, pending, run }: { plan: PlanDetail; me: string; pending: boolean; run: Run }) {
  const mine = plan.availability.filter((a) => a.user_id === me);
  const [date, setDate] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState("18:00");
  const [end, setEnd] = useState("22:00");
  const [open, setOpen] = useState(mine.length === 0);

  // Free time on my calendar that isn't marked here yet (DECISIONS: offered as suggestions to confirm)
  const fromCalendar = plan.mySlots.filter(
    (s) =>
      !mine.some(
        (m) => m.avail_date === s.slot_date && minutes(m.start_time) < minutes(s.end_time) && minutes(m.end_time) > minutes(s.start_time),
      ),
  );

  return (
    <div className="space-y-3 rounded-2xl bg-white p-3">
      <p className="font-bold">When are you free?</p>

      {mine.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {mine.map((m) => (
            <li key={m.availability_id} className="flex items-center gap-1 rounded-full bg-lavender py-1 pr-1.5 pl-3 text-[14px] font-semibold">
              {shortDay(m.avail_date)} · {range(m.start_time, m.end_time)}
              <button
                type="button"
                aria-label={`Remove ${shortDay(m.avail_date)} ${range(m.start_time, m.end_time)}`}
                className="flex size-6 items-center justify-center rounded-full hover:bg-white"
                disabled={pending}
                onClick={() => run(() => removeAvailability(m.availability_id))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {fromCalendar.length > 0 && (
        <div className="space-y-1.5">
          <p className="sq-muted font-semibold">From your calendar</p>
          <ul className="flex flex-wrap gap-1.5">
            {fromCalendar.slice(0, 6).map((s) => (
              <li key={`${s.slot_date}-${s.start_time}`}>
                <button
                  type="button"
                  disabled={pending}
                  className="rounded-full border-2 border-dashed border-green px-3 py-1 text-[14px] font-semibold hover:bg-[#E3F8F1]"
                  onClick={() => run(() => addAvailability(plan.plan_id, s.slot_date, hhmm(s.start_time), hhmm(s.end_time)))}
                >
                  + {shortDay(s.slot_date)} · {range(s.start_time, s.end_time)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {open ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = allDay ? ALL_DAY : { start, end };
            run(() => addAvailability(plan.plan_id, date, t.start, t.end), () => setDate(""));
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="sq-label">Date</span>
              <input type="date" min={todayIL()} value={date} onChange={(e) => setDate(e.target.value)} required className="sq-field !w-44" />
            </label>
            <div className="flex rounded-full bg-sky p-1" role="group" aria-label="How long">
              {[
                { label: "Time window", value: false },
                { label: "All day", value: true },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={allDay === o.value}
                  onClick={() => setAllDay(o.value)}
                  className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${allDay === o.value ? "bg-white shadow-sm" : "text-muted"}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          {!allDay && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="sq-label">From</span>
                <input type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} required className="sq-field" />
              </label>
              <label className="block">
                <span className="sq-label">To</span>
                <input type="time" step={900} value={end} onChange={(e) => setEnd(e.target.value)} required className="sq-field" />
              </label>
            </div>
          )}
          <button type="submit" className="sq-btn sq-btn--secondary" disabled={pending || !date}>
            Add
          </button>
        </form>
      ) : (
        <button type="button" className="font-semibold text-blue hover:underline" onClick={() => setOpen(true)}>
          + Add another time
        </button>
      )}
    </div>
  );
}
