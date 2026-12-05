"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { fromMinutes, minutes, todayIL, WEEKDAYS, type Ymd } from "@/lib/calendar";
import type { Availability, PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import { fillFromCalendar, paintAvailability, pickTime, type PlanResult } from "./plan-actions";

type Run = (a: () => Promise<PlanResult>, after?: () => void) => void;
/** Whole hours on one day: from–to (to is exclusive, 24 = midnight) */
type Range = { date: Ymd; from: number; to: number };
type Paint = Range & { free: boolean };
type Mode = "everyone" | "mine";
type Who = { free: Person[]; partly: { person: Person; marks: Availability[] }[] };

/** The grid shows a row per hour, 07:00 to midnight ("All day" still covers the whole day) */
const FIRST = 7;
const HOURS = Array.from({ length: 24 - FIRST }, (_, i) => FIRST + i);
const WEEKS_AHEAD = 12;
const EMPTY = "#F1F4FB";

const toDate = (d: Ymd) => new Date(`${d}T00:00:00Z`);
const addDays = (d: Ymd, n: number): Ymd => {
  const x = toDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const sundayOf = (d: Ymd) => addDays(d, -toDate(d).getUTCDay());
const fmt = (d: Ymd, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(toDate(d));
const shortDay = (d: Ymd) => fmt(d, { weekday: "short", day: "numeric", month: "short" });
const hourLabel = (h: number) => fromMinutes(h * 60);

/** Do these marks (one person, one day) cover start–end (minutes) without a gap? */
function covers(marks: { start_time: string; end_time: string }[], start: number, end: number) {
  let at = start;
  for (const m of [...marks].sort((a, b) => minutes(a.start_time) - minutes(b.start_time))) {
    if (minutes(m.start_time) > at) break;
    at = Math.max(at, minutes(m.end_time));
    if (at >= end) return true;
  }
  return at >= end;
}
const touches = (marks: Availability[], start: number, end: number) =>
  marks.some((m) => minutes(m.start_time) < end && minutes(m.end_time) > start);

function whoIsFree(members: Map<string, Person>, byPersonDay: Map<string, Availability[]>, r: Range): Who {
  const who: Who = { free: [], partly: [] };
  for (const p of members.values()) {
    const day = byPersonDay.get(`${p.user_id}|${r.date}`) ?? [];
    if (covers(day, r.from * 60, r.to * 60)) who.free.push(p);
    else if (touches(day, r.from * 60, r.to * 60)) who.partly.push({ person: p, marks: day });
  }
  return who;
}

/**
 * DECISIONS "Finding a time": a week grid, days as columns and hours as rows. Each hour is
 * shaded by how many people in the plan are free (a heatmap); tap it to see who. People mark
 * their own free time by dragging on the same grid, or tap a day for all day. The host taps
 * or drags to pick, then sets the exact start time. Swipe or the arrows move between weeks.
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
  const today = todayIL();
  // On a Saturday this week has only today left: open on next week (still reachable with ‹)
  const thisWeek = sundayOf(today);
  const startWeek = toDate(today).getUTCDay() === 6 ? addDays(thisWeek, 7) : thisWeek;
  const lastWeek = addDays(thisWeek, WEEKS_AHEAD * 7);

  // Everyone in the plan right now: the host, confirmed and invited people
  const members = useMemo(() => {
    const byId = new Map<string, Person>();
    for (const p of [...plan.confirmed, ...plan.invited]) byId.set(p.user_id, p);
    return byId;
  }, [plan.confirmed, plan.invited]);
  const total = members.size;

  // Only marks of people still in the plan count
  const marks = useMemo(() => plan.availability.filter((a) => members.has(a.user_id)), [plan.availability, members]);
  const byPersonDay = useMemo(() => {
    const map = new Map<string, Availability[]>();
    for (const m of marks) {
      const key = `${m.user_id}|${m.avail_date}`;
      map.set(key, [...(map.get(key) ?? []), m]);
    }
    return map;
  }, [marks]);
  const marked = new Set(marks.map((m) => m.user_id));
  const notYet = [...members.values()].filter((p) => !marked.has(p.user_id));

  // Start on the first week with marks (or this week)
  const [week, setWeek] = useState<Ymd>(() => {
    const first = marks.map((m) => m.avail_date).filter((d) => d >= today).sort()[0];
    return first ? sundayOf(first) : startWeek;
  });
  const [mode, setMode] = useState<Mode>(() => (plan.isHost || marked.has(me) ? "everyone" : "mine"));
  const [sheet, setSheet] = useState<Range | null>(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const go = (delta: number) =>
    setWeek((w) => {
      const next = addDays(w, delta * 7);
      return next < thisWeek || next > lastWeek ? w : next;
    });
  const marksAfter = marks.some((m) => m.avail_date > days[6]);
  const marksBefore = marks.some((m) => m.avail_date < week && m.avail_date >= today);

  // How many are free in each hour this week; the best hours get a ring
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of days)
      for (const h of HOURS) map.set(`${d}|${h}`, whoIsFree(members, byPersonDay, { date: d, from: h, to: h + 1 }).free.length);
    return map;
  }, [days, members, byPersonDay]);
  const best = Math.max(0, ...counts.values());

  // My paints show at once; dropped when fresh data comes back from the server
  const [paints, setPaints] = useState<{ list: Paint[]; base: Availability[] }>({ list: [], base: plan.availability });
  const pendingPaints = paints.base === plan.availability ? paints.list : [];
  const myDay = (date: Ymd) => byPersonDay.get(`${me}|${date}`) ?? [];
  const painted = (date: Ymd, h: number) => {
    let state: boolean | null = null;
    for (const p of pendingPaints) if (p.date === date && h >= p.from && h < p.to) state = p.free;
    return state;
  };
  const isMine = (date: Ymd, h: number) => painted(date, h) ?? covers(myDay(date), h * 60, (h + 1) * 60);
  const partlyMine = (date: Ymd, h: number) =>
    painted(date, h) === null && !isMine(date, h) && touches(myDay(date), h * 60, (h + 1) * 60);
  const isAllDay = (date: Ymd) => {
    const last = [...pendingPaints].reverse().find((p) => p.date === date);
    if (last) return last.free && last.from === 0 && last.to === 24;
    return covers(myDay(date), 0, 1440);
  };
  const onMyCalendar = (date: Ymd, h: number) =>
    covers(plan.mySlots.filter((s) => s.slot_date === date), h * 60, (h + 1) * 60);

  const paint = (p: Paint) => {
    setPaints((cur) => ({ list: [...(cur.base === plan.availability ? cur.list : []), p], base: plan.availability }));
    run(async () => {
      const res = await paintAvailability(plan.plan_id, p.date, hourLabel(p.from), hourLabel(p.to), p.free);
      if (!res.ok) setPaints({ list: [], base: plan.availability });
      return res;
    });
  };

  // ------------------------------------------------------------ touch and mouse
  // Tap = one hour. Drag up or down = a range on that day. Swipe sideways = another week.
  const grid = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; cell: Range | null; kind: "tap" | "drag" | "swipe" } | null>(null);
  const [drag, setDrag] = useState<Paint | null>(null);
  const canDrag = mode === "mine" || plan.isHost;

  const hourAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-h]");
    return el ? Number(el.dataset.h) : null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-date]");
    const date = hit?.dataset.date;
    const cell = hit && date && date >= today ? { date, from: Number(hit.dataset.h), to: Number(hit.dataset.h) + 1 } : null;
    gesture.current = { x: e.clientX, y: e.clientY, cell, kind: "tap" };
    if (cell && canDrag) {
      grid.current?.setPointerCapture(e.pointerId);
      setDrag({ ...cell, free: !isMine(cell.date, cell.from) });
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.kind === "tap") {
      if (Math.abs(dx) > 28 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
        g.kind = "swipe";
        setDrag(null);
      } else if (canDrag && g.cell && Math.abs(dy) > 8) g.kind = "drag";
    }
    if (g.kind === "drag" && g.cell) {
      const h = hourAt(e.clientX, e.clientY);
      const start = g.cell.from;
      if (h !== null) setDrag((d) => d && { ...d, from: Math.min(start, h), to: Math.max(start, h) + 1 });
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    const d = drag;
    gesture.current = null;
    setDrag(null);
    if (!g) return;
    if (g.kind === "swipe") return go(e.clientX < g.x ? 1 : -1);
    if (!g.cell) return;
    const range = g.kind === "drag" && d ? d : g.cell;
    if (mode === "mine") paint({ date: range.date, from: range.from, to: range.to, free: d?.free ?? !isMine(range.date, range.from) });
    else setSheet({ date: range.date, from: range.from, to: range.to });
  };
  const onPointerCancel = () => {
    gesture.current = null;
    setDrag(null);
  };

  const steps = Math.max(1, Math.min(total, 5));
  const legend = Array.from({ length: steps }, (_, i) => (i + 1) / steps);
  const calendarThisWeek = plan.mySlots.some((s) => s.slot_date >= days[0] && s.slot_date <= days[6] && s.slot_date >= today);

  return (
    <section className="space-y-3" aria-labelledby="find-a-time">
      <div>
        <h3 id="find-a-time" className="sq-card-title">Find a time</h3>
        <p className="sq-muted">
          {plan.isHost
            ? "Everyone marks when they're free. Tap or drag on the grid to pick the time."
            : `Mark when you're free. ${plan.host.first_name} picks the time.`}
        </p>
      </div>

      <div className="flex rounded-full bg-white p-1" role="tablist" aria-label="Show">
        {(
          [
            ["everyone", `Everyone · ${marked.size}/${total} marked`],
            ["mine", "My times"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => setMode(value)}
            className={`flex-1 rounded-full px-3 py-2 text-[14px] font-bold transition-colors ${
              mode === value ? "bg-navy text-white" : "text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-3xl bg-white p-2 pb-3 select-none">
        <div className="mb-1 flex touch-pan-y items-center justify-between px-1">
          <button
            type="button"
            aria-label="Previous week"
            disabled={week <= thisWeek}
            onClick={() => go(-1)}
            className="relative flex size-10 items-center justify-center rounded-full text-[22px] font-bold hover:bg-sky disabled:opacity-25"
          >
            ‹{marksBefore && <Dot />}
          </button>
          <p className="font-bold" aria-live="polite">
            {fmt(days[0], { day: "numeric", month: "short" })} – {fmt(days[6], { day: "numeric", month: "short" })}
          </p>
          <button
            type="button"
            aria-label="Next week"
            disabled={week >= lastWeek}
            onClick={() => go(1)}
            className="relative flex size-10 items-center justify-center rounded-full text-[22px] font-bold hover:bg-sky disabled:opacity-25"
          >
            ›{marksAfter && <Dot />}
          </button>
        </div>

        <div
          ref={grid}
          role="grid"
          aria-label={mode === "mine" ? "Your free time this week" : "Who's free this week"}
          className="grid grid-cols-[1.75rem_repeat(7,minmax(0,1fr))] gap-[3px]"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <span />
          {days.map((d) => {
            const past = d < today;
            const allDay = mode === "mine" && !past && isAllDay(d);
            return (
              <button
                key={d}
                type="button"
                disabled={past || mode !== "mine" || pending}
                aria-label={mode === "mine" ? `${shortDay(d)}: ${allDay ? "clear the day" : "free all day"}` : shortDay(d)}
                aria-pressed={mode === "mine" ? allDay : undefined}
                onClick={() => paint({ date: d, from: 0, to: 24, free: !allDay })}
                className={`flex touch-pan-y flex-col items-center rounded-xl py-1 text-[11px] leading-tight font-semibold disabled:cursor-default ${
                  allDay ? "bg-blue text-white" : past ? "text-muted/40" : "text-muted"
                } ${mode === "mine" && !past && !allDay ? "bg-sky/60" : ""}`}
              >
                {WEEKDAYS[toDate(d).getUTCDay()]}
                <span
                  className={`mt-0.5 flex size-6 items-center justify-center rounded-full text-[14px] font-bold ${
                    d === today && !allDay ? "bg-blue text-white" : allDay ? "" : past ? "" : "text-navy"
                  }`}
                >
                  {toDate(d).getUTCDate()}
                </span>
              </button>
            );
          })}

          {HOURS.map((h) => (
            <Fragment key={h}>
              <span className="-mt-1.5 touch-pan-y pr-1 text-right text-[10px] font-semibold text-muted" aria-hidden="true">
                {String(h).padStart(2, "0")}
              </span>
              {days.map((d) => {
                const past = d < today;
                const n = counts.get(`${d}|${h}`) ?? 0;
                const inDrag = drag && drag.date === d && h >= drag.from && h < drag.to;
                let bg = EMPTY;
                let cls = "";
                if (past) bg = `repeating-linear-gradient(45deg, ${EMPTY} 0 4px, #fff 4px 8px)`;
                else if (mode === "everyone") {
                  if (n > 0) {
                    const ratio = n / Math.max(total, 1);
                    bg = `rgba(18, 184, 134, ${0.18 + 0.82 * ratio})`;
                    cls = ratio > 0.55 ? "text-white" : "text-navy";
                  }
                  if (n === best && best >= 2) cls += " ring-2 ring-inset ring-navy";
                  if (inDrag) cls += " !ring-[3px] !ring-inset !ring-blue";
                } else {
                  if (inDrag) bg = drag.free ? "var(--sq-blue)" : EMPTY;
                  else if (isMine(d, h)) bg = "var(--sq-blue)";
                  else if (partlyMine(d, h)) bg = `linear-gradient(180deg, var(--sq-blue) 0 50%, ${EMPTY} 50%)`;
                  else if (onMyCalendar(d, h)) cls = "outline-2 outline-dashed -outline-offset-2 outline-green";
                  if (inDrag) cls += " ring-2 ring-inset ring-navy";
                }
                return (
                  <span
                    key={d}
                    role="gridcell"
                    data-date={past ? undefined : d}
                    data-h={h}
                    aria-label={`${shortDay(d)} ${hourLabel(h)}: ${
                      mode === "mine" ? (isMine(d, h) ? "you're free" : "not marked") : `${n} of ${total} free`
                    }`}
                    className={`flex h-[30px] items-center justify-center rounded-md text-[11px] font-bold transition-colors ${cls} ${
                      past ? "" : canDrag ? "cursor-pointer touch-none" : "cursor-pointer touch-pan-y"
                    }`}
                    style={{ background: bg }}
                  >
                    {mode === "everyone" && !past && n > 0 ? n : ""}
                  </span>
                );
              })}
            </Fragment>
          ))}
        </div>

        {mode === "everyone" ? (
          <div className="mt-3 flex items-center justify-center gap-1.5 text-[12px] font-semibold text-muted" aria-hidden="true">
            <span className="mr-1">Fewer</span>
            {legend.map((ratio) => (
              <span key={ratio} className="size-4 rounded" style={{ background: `rgba(18, 184, 134, ${0.18 + 0.82 * ratio})` }} />
            ))}
            <span className="ml-1">More free</span>
          </div>
        ) : (
          <p className="mt-3 px-1 text-center text-[13px] font-semibold text-muted">
            Drag over the hours you&apos;re free. Tap a day for all day.
          </p>
        )}
      </div>

      {mode === "mine" && calendarThisWeek && (
        <button
          type="button"
          className="sq-btn sq-btn--secondary"
          disabled={pending}
          onClick={() => run(() => fillFromCalendar(plan.plan_id, days))}
        >
          Add my free time from my calendar
        </button>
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

      {plan.isHost && (
        <button type="button" className="sq-muted font-semibold hover:underline" onClick={onSetDirectly}>
          Or set the date yourself
        </button>
      )}

      {sheet && (
        <TimeSheet
          key={`${sheet.date}-${sheet.from}-${sheet.to}`}
          range={sheet}
          total={total}
          who={whoIsFree(members, byPersonDay, sheet)}
          me={me}
          isHost={plan.isHost}
          pending={pending}
          onClose={() => setSheet(null)}
          onPick={(time) => run(() => pickTime(plan.plan_id, sheet.date, time), () => setSheet(null))}
        />
      )}
    </section>
  );
}

function Dot() {
  return <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-pink" title="Marks that week" />;
}

/** The hours I tapped: who's free; the host sets the exact start time */
function TimeSheet({
  range,
  total,
  who,
  me,
  isHost,
  pending,
  onClose,
  onPick,
}: {
  range: Range;
  total: number;
  who: Who;
  me: string;
  isHost: boolean;
  pending: boolean;
  onClose: () => void;
  onPick: (time: string) => void;
}) {
  const start = range.from * 60;
  const latest = Math.min(range.to * 60 - 15, 23 * 60 + 45);
  const [time, setTime] = useState(fromMinutes(start));
  const inside = minutes(time) >= start && minutes(time) <= latest;
  const name = (p: Person) => (p.user_id === me ? "You" : p.first_name);
  const busy = total - who.free.length - who.partly.length;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="time-sheet">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-navy/40" onClick={onClose} />
      <div className="sq-sheet relative w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 pb-8 shadow-2xl">
        <span className="mx-auto block h-1.5 w-10 rounded-full bg-sky" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p id="time-sheet" className="text-[19px] font-extrabold">
              {shortDay(range.date)} · {hourLabel(range.from)}–{hourLabel(range.to)}
            </p>
            <p className="sq-muted">
              {who.free.length} of {total} free the whole time
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky font-bold"
          >
            ×
          </button>
        </div>

        {who.free.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Free">
            {who.free.map((p) => (
              <li key={p.user_id} className="flex items-center gap-1 rounded-full bg-[#E3F8F1] py-0.5 pr-2.5 pl-0.5 text-[14px] font-semibold">
                <Avatar user={p} size={22} />
                {name(p)}
              </li>
            ))}
          </ul>
        )}
        {who.partly.length > 0 && (
          <div className="space-y-1">
            <p className="sq-muted font-semibold">Free for part of it</p>
            <ul className="space-y-1">
              {who.partly.map(({ person, marks }) => (
                <li key={person.user_id} className="flex items-center gap-2 text-[14px] font-semibold">
                  <Avatar user={person} size={22} />
                  {name(person)}
                  <span className="text-muted">
                    {marks.map((m) => `${fromMinutes(minutes(m.start_time))}–${fromMinutes(minutes(m.end_time))}`).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {busy > 0 && <p className="sq-muted">{busy} not free or haven&apos;t marked</p>}

        {isHost && (
          <form
            className="space-y-2 border-t border-sky pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (inside) onPick(time);
            }}
          >
            <label className="block">
              <span className="sq-label">Starts at</span>
              <input
                type="time"
                step={900}
                min={fromMinutes(start)}
                max={fromMinutes(latest)}
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="sq-field"
                required
              />
            </label>
            {!inside && (
              <p className="sq-muted">
                Pick a time between {fromMinutes(start)} and {fromMinutes(latest)}.
              </p>
            )}
            <button type="submit" className="sq-btn sq-btn--confirm" disabled={pending || !inside}>
              Set {shortDay(range.date)}, {time}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
