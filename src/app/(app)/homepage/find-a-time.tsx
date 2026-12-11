"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { BottomSheet } from "@/components/bottom-sheet";
import { colorForId } from "@/lib/brand";
import { addMonths, fromMinutes, minutes, monthGrid, monthLabel, todayIL, WEEKDAYS, type Ymd } from "@/lib/calendar";
import { heat, overlapWindows } from "@/lib/overlap";
import type { Availability, PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import { fillFromCalendar, paintAvailability, pickTime } from "./plan-actions";
import type { Run } from "./plan-run";
import { shortName } from "@/lib/format";

/** Whole hours on one day: from–to (to is exclusive, 24 = midnight) */
type Range = { date: Ymd; from: number; to: number };
type Paint = Range & { free: boolean };
type Who = { free: Person[]; partly: { person: Person; marks: Availability[] }[] };

/** The day view shows 07:00 to midnight, an hour per row ("All day" still covers the whole day) */
const FIRST = 7;
const HOURS = Array.from({ length: 24 - FIRST }, (_, i) => FIRST + i);
const ROW = 34;
const MONTHS_AHEAD = 3;

const toDate = (d: Ymd) => new Date(`${d}T00:00:00Z`);
const addDays = (d: Ymd, n: number): Ymd => {
  const x = toDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const longDay = (d: Ymd) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(toDate(d));
const shortDay = (d: Ymd) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(toDate(d));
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

/** Heat colors, like the homepage calendar: share of the plan free at the same time */
function heatClass(n: number, total: number) {
  if (n <= 0) return "";
  const r = n / Math.max(total, 1);
  if (r >= 1) return "bg-green text-white";
  if (r >= 0.67) return "bg-[#6FD8B0]";
  if (r >= 0.34) return "bg-[#A6E9CF]";
  return "bg-[#D7F5EA]";
}

/**
 * DECISIONS "Finding a time": a month view (days only, shaded by the most people in the plan
 * free at the same time that day; "All day" marks whole days) and a day view (an hour
 * timeline with everyone's free time: drag to mark mine; the host taps or drags to pick and
 * sets the exact start time). Same look as the homepage calendar.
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

  // Everyone in the plan right now (host, confirmed, invited); me first, then by name
  const members = useMemo(() => {
    const byId = new Map<string, Person>();
    for (const p of [...plan.confirmed, ...plan.invited]) byId.set(p.user_id, p);
    return byId;
  }, [plan.confirmed, plan.invited]);
  const total = members.size;
  const others = useMemo(
    () => [...members.values()].filter((p) => p.user_id !== me).sort((a, b) => shortName(a).localeCompare(shortName(b))),
    [members, me],
  );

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
  const dayMarks = (who: string, date: Ymd) => byPersonDay.get(`${who}|${date}`) ?? [];

  const whoIsFree = (r: Range): Who => {
    const who: Who = { free: [], partly: [] };
    for (const p of members.values()) {
      const day = dayMarks(p.user_id, r.date);
      if (covers(day, r.from * 60, r.to * 60)) who.free.push(p);
      else if (touches(day, r.from * 60, r.to * 60)) who.partly.push({ person: p, marks: day });
    }
    return who;
  };

  // The most people free at the same time, per day (the month's shading)
  const dayHeat = useMemo(() => {
    const map = new Map<Ymd, number>();
    const everyone = new Set(members.keys());
    const dates = new Set(marks.map((m) => m.avail_date));
    for (const d of dates) {
      const slots = marks
        .filter((m) => m.avail_date === d)
        .map((m) => ({ owner_id: m.user_id, slot_date: d, start_time: m.start_time, end_time: m.end_time }));
      map.set(d, heat(overlapWindows(slots, everyone, 1)));
    }
    return map;
  }, [marks, members]);

  // My paints show at once; dropped when fresh data comes back from the server
  const [paints, setPaints] = useState<{ list: Paint[]; base: Availability[] }>({ list: [], base: plan.availability });
  const pendingPaints = paints.base === plan.availability ? paints.list : [];
  const painted = (date: Ymd, h: number) => {
    let state: boolean | null = null;
    for (const p of pendingPaints) if (p.date === date && h >= p.from && h < p.to) state = p.free;
    return state;
  };
  const isMine = (date: Ymd, h: number) => painted(date, h) ?? covers(dayMarks(me, date), h * 60, (h + 1) * 60);
  const isAllDay = (date: Ymd) => {
    const last = [...pendingPaints].reverse().find((p) => p.date === date);
    if (last) return last.free && last.from === 0 && last.to === 24;
    return covers(dayMarks(me, date), 0, 1440);
  };
  const markedDay = (date: Ymd) => {
    const last = [...pendingPaints].reverse().find((p) => p.date === date);
    if (last) return last.free;
    return dayMarks(me, date).length > 0;
  };
  const paint = (p: Paint) => {
    setPaints((cur) => ({ list: [...(cur.base === plan.availability ? cur.list : []), p], base: plan.availability }));
    run(async () => {
      const res = await paintAvailability(plan.plan_id, p.date, hourLabel(p.from), hourLabel(p.to), p.free);
      if (!res.ok) setPaints({ list: [], base: plan.availability });
      return res;
    });
  };

  // ------------------------------------------------------------ month / day
  const [day, setDay] = useState<Ymd | null>(null);
  const [month, setMonth] = useState(() => {
    const first = marks.map((m) => m.avail_date).filter((d) => d >= today).sort()[0] ?? today;
    return { year: +first.slice(0, 4), month: +first.slice(5, 7) };
  });
  const [allDayMode, setAllDayMode] = useState(false);
  const [sheet, setSheet] = useState<Range | null>(null);

  return (
    <section className="space-y-3" aria-labelledby="find-a-time" data-tour="find-a-time">
      <div className="flex items-baseline gap-2">
        <h3 id="find-a-time" className="sq-card-title">Find a time</h3>
        <span className="sq-muted text-[13px] font-semibold">
          {marked.size} of {total} marked
        </span>
      </div>

      {day ? (
        <DayView
          day={day}
          today={today}
          setDay={setDay}
          me={me}
          others={others}
          members={members}
          total={total}
          isHost={plan.isHost}
          pending={pending}
          dayMarks={dayMarks}
          isMine={isMine}
          isAllDay={isAllDay}
          whoFree={(r) => whoIsFree(r).free.length}
          calendarToday={plan.mySlots.filter((s) => s.slot_date === day)}
          onPaint={paint}
          onFill={() => run(() => fillFromCalendar(plan.plan_id, [day]))}
          onPick={setSheet}
          lastDay={addDays(today, 31 * (MONTHS_AHEAD + 1))}
        />
      ) : (
        <MonthView
          month={month}
          setMonth={setMonth}
          today={today}
          total={total}
          dayHeat={dayHeat}
          markedDay={markedDay}
          isAllDay={isAllDay}
          allDayMode={allDayMode}
          setAllDayMode={setAllDayMode}
          pending={pending}
          onDay={(d) => (allDayMode ? paint({ date: d, from: 0, to: 24, free: !isAllDay(d) }) : setDay(d))}
        />
      )}

      {notYet.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="sq-muted font-semibold">Haven&apos;t marked yet:</span>
          {notYet.map((p) => (
            <span key={p.user_id} className="flex items-center gap-1 rounded-full bg-white py-0.5 pr-2.5 pl-0.5 text-[14px] font-semibold">
              <Avatar user={p} size={22} />
              {p.user_id === me ? "You" : shortName(p)}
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
          who={whoIsFree(sheet)}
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

// ---------------------------------------------------------------- month

function MonthView({
  month,
  setMonth,
  today,
  total,
  dayHeat,
  markedDay,
  isAllDay,
  allDayMode,
  setAllDayMode,
  pending,
  onDay,
}: {
  month: { year: number; month: number };
  setMonth: (m: { year: number; month: number }) => void;
  today: Ymd;
  total: number;
  dayHeat: Map<Ymd, number>;
  markedDay: (d: Ymd) => boolean;
  isAllDay: (d: Ymd) => boolean;
  allDayMode: boolean;
  setAllDayMode: (on: boolean) => void;
  pending: boolean;
  onDay: (d: Ymd) => void;
}) {
  const first = { year: +today.slice(0, 4), month: +today.slice(5, 7) };
  const last = addMonths(first.year, first.month, MONTHS_AHEAD);
  const key = (m: { year: number; month: number }) => m.year * 12 + m.month;
  const canBack = key(month) > key(first);
  const canNext = key(month) < key(last);
  const go = (delta: number) => {
    const next = addMonths(month.year, month.month, delta);
    if (key(next) >= key(first) && key(next) <= key(last)) setMonth(next);
  };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const weeks = monthGrid(month.year, month.month);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[20px] font-extrabold">{monthLabel(month.year, month.month)}</p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous month"
            disabled={!canBack}
            onClick={() => go(-1)}
            className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold disabled:opacity-30"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next month"
            disabled={!canNext}
            onClick={() => go(1)}
            className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold disabled:opacity-30"
          >
            ›
          </button>
        </div>
      </div>

      <button
        type="button"
        aria-pressed={allDayMode}
        onClick={() => setAllDayMode(!allDayMode)}
        className={`flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[15px] font-bold transition-colors ${
          allDayMode ? "bg-blue text-white" : "bg-white text-navy"
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex size-5 items-center justify-center rounded-md border-2 text-[12px] ${allDayMode ? "border-white" : "border-blue"}`}
        >
          {allDayMode ? "✓" : ""}
        </span>
        {allDayMode ? "Tap your free days · Done" : "All day"}
      </button>

      <div
        className="sq-card touch-pan-y !p-2"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(e.clientY - s.y)) go(dx < 0 ? 1 : -1);
        }}
      >
        <div className="grid grid-cols-7 text-center text-[13px] font-semibold text-muted">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-1.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weeks.flat().map((date) => {
            const inMonth = +date.slice(5, 7) === month.month;
            const past = date < today;
            const n = dayHeat.get(date) ?? 0;
            const allDay = !past && isAllDay(date);
            const mine = !past && markedDay(date);
            const showAllDay = allDayMode && allDay;
            return (
              <button
                key={date}
                type="button"
                disabled={past || (allDayMode && pending)}
                onClick={() => onDay(date)}
                aria-label={[
                  shortDay(date),
                  n > 0 && `up to ${n} of ${total} free at the same time`,
                  allDay ? "you're free all day" : mine && "you marked time",
                ]
                  .filter(Boolean)
                  .join(", ")}
                aria-pressed={allDayMode ? allDay : undefined}
                className={`relative flex aspect-square min-h-11 flex-col items-center justify-between rounded-xl p-1 text-[15px] transition hover:ring-2 hover:ring-blue/40 disabled:hover:ring-0 ${
                  showAllDay ? "bg-blue text-white" : past ? "" : heatClass(n, total)
                } ${inMonth ? "" : "opacity-40"} ${date === today ? "ring-2 ring-navy" : ""} ${
                  allDayMode && !past && !allDay ? "outline-2 -outline-offset-2 outline-dashed outline-blue/40" : ""
                }`}
              >
                <span className={`font-semibold ${past ? "text-muted/60" : ""}`}>{+date.slice(8)}</span>
                <span className="flex h-3 items-center gap-0.5 text-[10px] leading-none font-bold" aria-hidden="true">
                  {!past && n > 0 && !showAllDay && <span>{n}</span>}
                  {mine && <span className={`size-1.5 rounded-full ${showAllDay ? "bg-white" : "bg-blue"}`} />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <ul className="sq-muted flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-blue" /> You marked time
        </li>
        <li className="flex items-center gap-1.5">
          <span className="flex gap-0.5">
            <span className="h-3 w-3 rounded bg-[#D7F5EA]" />
            <span className="h-3 w-3 rounded bg-[#A6E9CF]" />
            <span className="h-3 w-3 rounded bg-[#6FD8B0]" />
            <span className="h-3 w-3 rounded bg-green" />
          </span>
          Most free at the same time (number)
        </li>
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- day

const DAY_HINT_KEY = "sq-day-hint-seen";

function DayView({
  day,
  today,
  setDay,
  me,
  others,
  members,
  total,
  isHost,
  pending,
  dayMarks,
  isMine,
  isAllDay,
  whoFree,
  calendarToday,
  onPaint,
  onFill,
  onPick,
  lastDay,
}: {
  day: Ymd;
  today: Ymd;
  setDay: (d: Ymd | null) => void;
  me: string;
  others: Person[];
  members: Map<string, Person>;
  total: number;
  isHost: boolean;
  pending: boolean;
  dayMarks: (who: string, date: Ymd) => Availability[];
  isMine: (date: Ymd, h: number) => boolean;
  isAllDay: (date: Ymd) => boolean;
  whoFree: (r: Range) => number;
  calendarToday: { start_time: string; end_time: string }[];
  onPaint: (p: Paint) => void;
  onFill: () => void;
  onPick: (r: Range) => void;
  lastDay: Ymd;
}) {
  // The how-to line shows only the first time someone opens a day (then never again on this device)
  const [hint] = useState(() => {
    try {
      return !localStorage.getItem(DAY_HINT_KEY);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(DAY_HINT_KEY, "1");
    } catch {}
  }, []);
  const counts = HOURS.map((h) => whoFree({ date: day, from: h, to: h + 1 }));
  const best = Math.max(0, ...counts);
  const allDay = isAllDay(day);
  const go = (delta: number) => {
    const next = addDays(day, delta);
    if (next >= today && next <= lastDay) setDay(next);
  };
  const meP = members.get(me);

  // ------------------------------------------------------------ touch and mouse
  // My column: drag to mark (or clear). Together: tap to see who; the host drags to pick.
  // Sideways swipe: the next or previous day.
  const gesture = useRef<{ x: number; y: number; top: number; lane: string; h: number; kind: "tap" | "drag" | "swipe" } | null>(null);
  const [drag, setDrag] = useState<Paint & { lane: string } | null>(null);
  const hourIn = (y: number, top: number) => Math.max(FIRST, Math.min(23, FIRST + Math.floor((y - top) / ROW)));
  const draggable = (lane: string) => lane === "me" || (lane === "all" && isHost);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const laneEl = (e.target as HTMLElement).closest<HTMLElement>("[data-lane]");
    if (!laneEl) {
      gesture.current = { x: e.clientX, y: e.clientY, top: 0, lane: "", h: 0, kind: "tap" };
      return;
    }
    const top = laneEl.getBoundingClientRect().top;
    const lane = laneEl.dataset.lane!;
    const h = hourIn(e.clientY, top);
    gesture.current = { x: e.clientX, y: e.clientY, top, lane, h, kind: "tap" };
    if (draggable(lane)) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setDrag({ date: day, from: h, to: h + 1, free: !isMine(day, h), lane });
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
      } else if (draggable(g.lane) && Math.abs(dy) > 8) g.kind = "drag";
    }
    if (g.kind === "drag") {
      const h = hourIn(e.clientY, g.top);
      setDrag((d) => d && { ...d, from: Math.min(g.h, h), to: Math.max(g.h, h) + 1 });
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    const d = drag;
    gesture.current = null;
    setDrag(null);
    if (!g) return;
    if (g.kind === "swipe") return go(e.clientX < g.x ? 1 : -1);
    if (!g.lane) return;
    const range = g.kind === "drag" && d ? { date: day, from: d.from, to: d.to } : { date: day, from: g.h, to: g.h + 1 };
    if (g.lane === "me") onPaint({ ...range, free: d?.free ?? !isMine(day, g.h) });
    else onPick(range);
  };
  const onPointerCancel = () => {
    gesture.current = null;
    setDrag(null);
  };

  /** A person's free time as bars on their column (exact minutes, clipped to the view) */
  const bars = (who: string, color: string) =>
    dayMarks(who, day).map((m) => {
      const s = Math.max(minutes(m.start_time), FIRST * 60);
      const e = minutes(m.end_time);
      if (e <= s) return null;
      return (
        <span
          key={m.availability_id}
          className="absolute inset-x-1 rounded-lg"
          style={{ top: ((s - FIRST * 60) / 60) * ROW + 1, height: ((e - s) / 60) * ROW - 2, background: color }}
        />
      );
    });

  const lanes: { id: string; head: React.ReactNode; body: React.ReactNode; touch: string }[] = [
    {
      id: "all",
      touch: isHost ? "touch-none" : "touch-pan-y",
      head: <span className="text-[11px] font-bold text-navy">Together</span>,
      body: HOURS.map((h, i) => {
        const n = counts[i];
        return (
          <span
            key={h}
            className={`absolute inset-x-0.5 flex items-center justify-center rounded-md text-[12px] font-bold ${heatClass(n, total)} ${
              n === best && best >= 2 ? "ring-2 ring-inset ring-navy" : ""
            }`}
            style={{ top: i * ROW + 1, height: ROW - 2 }}
          >
            {n > 0 ? n : ""}
          </span>
        );
      }),
    },
    {
      id: "me",
      touch: "touch-none",
      head: (
        <span className="flex flex-col items-center gap-0.5 text-[11px] font-bold text-blue">
          {meP && <Avatar user={meP} size={22} />}
          You
        </span>
      ),
      body: (
        <>
          {/* My calendar's free time: a dashed hint */}
          {calendarToday.map((s) => {
            const a = Math.max(minutes(s.start_time), FIRST * 60);
            const b = minutes(s.end_time);
            return b > a ? (
              <span
                key={s.start_time}
                className="absolute inset-x-1 rounded-lg border-2 border-dashed border-green"
                style={{ top: ((a - FIRST * 60) / 60) * ROW + 1, height: ((b - a) / 60) * ROW - 2 }}
              />
            ) : null;
          })}
          {HOURS.map((h, i) => {
            const inDrag = drag?.lane === "me" && h >= drag.from && h < drag.to;
            const on = inDrag ? drag.free : isMine(day, h);
            return on ? (
              <span key={h} className="absolute inset-x-1 rounded-md bg-blue" style={{ top: i * ROW + 1, height: ROW - 2 }} />
            ) : null;
          })}
        </>
      ),
    },
    ...others.map((p) => ({
      id: p.user_id,
      touch: "touch-pan-y",
      head: (
        <span className="flex min-w-0 flex-col items-center gap-0.5 text-[11px] font-semibold">
          <Avatar user={p} size={22} />
          <span className="max-w-full truncate">{shortName(p)}</span>
        </span>
      ),
      body: bars(p.user_id, colorForId(p.user_id).bg),
    })),
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDay(null)}
          className="flex items-center gap-1 rounded-full bg-white py-2 pr-4 pl-3 text-[15px] font-bold"
        >
          ‹ Month
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous day"
            disabled={day <= today}
            onClick={() => go(-1)}
            className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold disabled:opacity-30"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next day"
            disabled={day >= lastDay}
            onClick={() => go(1)}
            className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold disabled:opacity-30"
          >
            ›
          </button>
        </div>
      </div>
      <p className="text-[20px] font-extrabold" aria-live="polite">
        {longDay(day)}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={allDay}
          disabled={pending}
          onClick={() => onPaint({ date: day, from: 0, to: 24, free: !allDay })}
          className={`rounded-full px-4 py-2 text-[14px] font-bold ${allDay ? "bg-blue text-white" : "bg-white text-navy"}`}
        >
          {allDay ? "All day ✓" : "I'm free all day"}
        </button>
        {calendarToday.length > 0 && (
          <button type="button" disabled={pending} onClick={onFill} className="rounded-full bg-white px-4 py-2 text-[14px] font-bold text-navy">
            + From my calendar
          </button>
        )}
      </div>

      <div
        className="rounded-3xl bg-white p-2 select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <div className="overflow-x-auto">
          <div
            className="grid gap-x-1"
            style={{ gridTemplateColumns: `1.75rem 3rem repeat(${lanes.length - 1}, minmax(2.75rem, 1fr))` }}
          >
            <span />
            {lanes.map((l) => (
              <div key={l.id} className="flex h-12 items-end justify-center pb-1">
                {l.head}
              </div>
            ))}
            {/* Hour labels */}
            <div className="relative touch-pan-y" style={{ height: HOURS.length * ROW }} aria-hidden="true">
              {HOURS.map((h, i) => (
                <span key={h} className="absolute right-1 -translate-y-1/2 text-[10px] font-semibold text-muted" style={{ top: i * ROW }}>
                  {String(h).padStart(2, "0")}
                </span>
              ))}
            </div>
            {lanes.map((l) => (
              <div
                key={l.id}
                data-lane={l.id === "all" || l.id === "me" ? l.id : "person"}
                role="group"
                aria-label={l.id === "all" ? "Together: how many are free each hour" : l.id === "me" ? "Your free time" : undefined}
                className={`relative cursor-pointer rounded-xl ${l.touch} ${l.id === "me" ? "bg-[#EEF3FF]" : "bg-[#F6F8FD]"}`}
                style={{
                  height: HOURS.length * ROW,
                  backgroundImage: `repeating-linear-gradient(180deg, transparent 0 ${ROW - 1}px, #E6ECF8 ${ROW - 1}px ${ROW}px)`,
                }}
              >
                {l.body}
                {l.id === "all" && drag?.lane === "all" && (
                  <span
                    className="absolute inset-x-0 rounded-md ring-[3px] ring-blue ring-inset"
                    style={{ top: (drag.from - FIRST) * ROW, height: (drag.to - drag.from) * ROW }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {hint && (
        <p className="text-center text-[13px] font-semibold text-muted">
          Drag on your column to mark when you&apos;re free.{" "}
          {isHost ? "Tap or drag on Together to pick a time. " : "Tap Together to see who's free. "}
          Swipe sideways for another day.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the sheet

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
  const name = (p: Person) => (p.user_id === me ? "You" : shortName(p));
  const busy = total - who.free.length - who.partly.length;

  return (
    <BottomSheet
      title={`${shortDay(range.date)} · ${hourLabel(range.from)}–${hourLabel(range.to)}`}
      subtitle={`${who.free.length} of ${total} free the whole time`}
      onClose={onClose}
    >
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
    </BottomSheet>
  );
}
