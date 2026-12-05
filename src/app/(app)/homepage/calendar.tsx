"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { WEEKDAYS, monthLabel, type Ymd } from "@/lib/calendar";
import { overlapWindows, heat, type OverlapWindow } from "@/lib/overlap";
import type { GroupOption } from "@/components/audience-picker";
import type { Person } from "@/lib/types";
import { DayPanel } from "./day-panel";
import type { CalendarPlan, CalendarSlot } from "./types";

export type CalendarProps = {
  year: number;
  month: number;
  weeks: Ymd[][];
  today: Ymd;
  prevMonth: string;
  nextMonth: string;
  me: Person;
  friends: Person[];
  groups: GroupOption[];
  slots: CalendarSlot[];
  plans: CalendarPlan[];
};

/** Heat colors: how many of the selected friends are free at the same time */
const HEAT = ["", "", "bg-[#D7F5EA]", "bg-[#A6E9CF]", "bg-[#6FD8B0]"];
const heatClass = (n: number) => HEAT[Math.min(n, 4)];

type Filter = { kind: "all" } | { kind: "group"; id: number } | { kind: "friends"; ids: string[] };

export function Calendar(props: CalendarProps) {
  const { year, month, weeks, today, prevMonth, nextMonth, me, friends, groups, slots, plans } = props;
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [openDay, setOpenDay] = useState<Ymd | null>(null);
  const closeDay = useCallback(() => setOpenDay(null), []);

  // Whose free time counts for the heatmap (DECISIONS: all friends whose free time I can see,
  // narrowed to a Friend Group or to chosen friends)
  const selected = useMemo(() => {
    if (filter.kind === "group") return new Set(groups.find((g) => g.group_id === filter.id)?.member_ids ?? []);
    if (filter.kind === "friends") return new Set(filter.ids);
    return new Set(friends.map((f) => f.user_id));
  }, [filter, groups, friends]);

  const byDay = useMemo(() => {
    const map = new Map<Ymd, { mine: CalendarSlot[]; friends: CalendarSlot[]; plans: CalendarPlan[]; windows: OverlapWindow[] }>();
    const get = (d: Ymd) => {
      if (!map.has(d)) map.set(d, { mine: [], friends: [], plans: [], windows: [] });
      return map.get(d)!;
    };
    for (const s of slots) (s.owner_id === me.user_id ? get(s.slot_date).mine : get(s.slot_date).friends).push(s);
    for (const p of plans) get(p.plan_date).plans.push(p);
    for (const [, day] of map) day.windows = overlapWindows(day.friends, selected);
    return map;
  }, [slots, plans, me.user_id, selected]);

  const filterValue =
    filter.kind === "all" ? "all" : filter.kind === "group" ? `g:${filter.id}` : "friends";
  const isCurrentMonth = today.slice(0, 7) === `${year}-${String(month).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="sq-title">{monthLabel(year, month)}</h1>
        <div className="flex items-center gap-1.5">
          {!isCurrentMonth && (
            <Link href="/homepage" className="rounded-full bg-white px-3 py-2 text-[15px] font-semibold">
              Today
            </Link>
          )}
          <Link href={`/homepage?month=${prevMonth}`} aria-label="Previous month" className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold">
            ‹
          </Link>
          <Link href={`/homepage?month=${nextMonth}`} aria-label="Next month" className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold">
            ›
          </Link>
        </div>
      </div>

      {/* Heatmap filter */}
      <div className="space-y-2">
        <label className="flex items-center gap-2">
          <span className="sq-muted shrink-0 font-semibold">Show overlap for</span>
          <select
            value={filterValue}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "all") setFilter({ kind: "all" });
              else if (v === "friends") setFilter({ kind: "friends", ids: [] });
              else setFilter({ kind: "group", id: Number(v.slice(2)) });
            }}
            className="min-w-0 flex-1 rounded-full bg-white px-4 py-2 font-semibold"
          >
            <option value="all">All friends</option>
            {groups.map((g) => (
              <option key={g.group_id} value={`g:${g.group_id}`}>
                {g.name}
              </option>
            ))}
            <option value="friends">Choose friends…</option>
          </select>
        </label>
        {filter.kind === "friends" && (
          <div className="flex flex-wrap gap-2">
            {friends.length === 0 && <p className="sq-muted">Add friends on your profile first.</p>}
            {friends.map((f) => {
              const on = filter.ids.includes(f.user_id);
              return (
                <button
                  key={f.user_id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setFilter({
                      kind: "friends",
                      ids: on ? filter.ids.filter((x) => x !== f.user_id) : [...filter.ids, f.user_id],
                    })
                  }
                  className={`rounded-full px-3.5 py-1.5 text-[15px] font-semibold ${on ? "bg-blue text-white" : "bg-white"}`}
                >
                  {f.first_name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="sq-card !p-2 md:!p-3">
        <div className="grid grid-cols-7 text-center text-[13px] font-semibold text-muted">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-1.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weeks.flat().map((date) => {
            const day = byDay.get(date);
            const inMonth = +date.slice(5, 7) === month;
            const past = date < today;
            const h = day ? heat(day.windows) : 0;
            const activePlans = day?.plans.filter((p) => p.status === "active") ?? [];
            const cancelled = (day?.plans.length ?? 0) > activePlans.length;
            const label = [
              date,
              h >= 2 && `${h} friends free together`,
              day?.mine.length && "you're free",
              day?.friends.length && `${new Set(day.friends.map((s) => s.owner_id)).size} friends free`,
              activePlans.length && `${activePlans.length} plans`,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={date}
                type="button"
                onClick={() => setOpenDay(date)}
                aria-label={label}
                className={`relative flex aspect-square min-h-11 flex-col items-center justify-between rounded-xl p-1 text-[15px] transition hover:ring-2 hover:ring-blue/40 md:aspect-[4/3] md:p-1.5 ${
                  heatClass(h)
                } ${inMonth ? "" : "opacity-40"} ${date === today ? "ring-2 ring-navy" : ""}`}
              >
                <span className={`font-semibold ${past ? "text-muted" : ""}`}>{+date.slice(8)}</span>
                <span className="flex h-2 items-center gap-0.5" aria-hidden="true">
                  {day?.mine.length ? <span className="size-1.5 rounded-full bg-blue" /> : null}
                  {day?.friends.length ? <span className="size-1.5 rounded-full bg-violet" /> : null}
                  {activePlans.length ? <span className="size-1.5 rounded-full bg-pink" /> : null}
                  {cancelled && !activePlans.length ? <span className="size-1.5 rounded-full bg-muted/40" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <ul className="sq-muted flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-blue" /> You&apos;re free
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-violet" /> Friends free
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-pink" /> Plan
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-5 rounded bg-[#A6E9CF]" /> 2+ friends free together
        </li>
      </ul>

      {openDay && (
        <DayPanel
          date={openDay}
          today={today}
          friends={friends}
          groups={groups}
          day={byDay.get(openDay) ?? { mine: [], friends: [], plans: [], windows: [] }}
          onClose={closeDay}
        />
      )}
    </div>
  );
}
