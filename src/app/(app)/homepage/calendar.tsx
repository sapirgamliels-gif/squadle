"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Overlay } from "@/components/overlay";
import type { PlanDetail } from "@/lib/plans";
import { WEEKDAYS, hhmm, monthLabel, type Ymd } from "@/lib/calendar";
import { overlapWindows, heat, type OverlapWindow } from "@/lib/overlap";
import type { GroupOption } from "@/components/audience-picker";
import type { Person } from "@/lib/types";
import { DayPanel } from "./day-panel";
import { planLine } from "./plan-line";
import { PlanForm, type PlanFormStart } from "./plan-form";
import { PlanPanel } from "./plan-panel";
import type { CalendarPlan, CalendarSlot } from "./types";
import { saveOverlapFilter, validOverlapFilter, type OverlapFilter } from "./overlap-filter";
import { shortName } from "@/lib/format";
import { useTour } from "@/components/tour/tour-provider";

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
  undated: CalendarPlan[];
  /** Plans with a date, from today on, soonest first */
  upcoming: CalendarPlan[];
  monthParam: string | null;
  openPlan: PlanDetail | null;
  planNotFound: boolean;
  /** The heatmap filter saved from last time */
  overlapFilter: OverlapFilter;
};

/** Plans I'm part of (hosting, going, invited, asked to join) vs. ones I can only see */
const isMine = (p: CalendarPlan) => p.is_host || ["confirmed", "invited", "requested"].includes(p.my_status ?? "");

/** Heat colors: how many of the selected friends are free at the same time */
const HEAT = ["", "", "bg-[#D7F5EA]", "bg-[#A6E9CF]", "bg-[#6FD8B0]"];
const heatClass = (n: number) => HEAT[Math.min(n, 4)];

type Filter = OverlapFilter;

export function Calendar(props: CalendarProps) {
  const { year, month, weeks, today, prevMonth, nextMonth, me, monthParam } = props;
  const router = useRouter();
  // The product tour shows its demo squad instead of my data (display only, DECISIONS "Product tour").
  // My real data stays as it is underneath and comes back the moment the tour ends.
  const { demo, demoPlanOpen } = useTour();
  const { friends, groups, slots, plans, undated } = demo ?? props;
  // The tour's demo has no upcoming list of its own: its dated plans from today on
  const upcoming = demo
    ? demo.plans.filter((p) => p.plan_date && p.plan_date >= today && p.status === "active")
    : props.upcoming;
  const openPlan = demo ? (demoPlanOpen ? demo.fridayDrinks : null) : props.openPlan;
  const planNotFound = !demo && props.planNotFound;
  const [picked, pickFilter] = useState<Filter>(props.overlapFilter);
  const filter = useMemo(
    () =>
      demo
        ? ({ kind: "all" } as const)
        : validOverlapFilter(
            picked,
            groups.map((g) => g.group_id),
            friends.map((f) => f.user_id),
          ),
    [demo, picked, groups, friends],
  );
  const setFilter = (f: Filter) => {
    if (demo) return;
    pickFilter(f);
    saveOverlapFilter(f, me.user_id);
  };
  const [openDay, setOpenDay] = useState<Ymd | null>(null);
  const [planForm, setPlanForm] = useState<PlanFormStart | null>(null);
  const closeDay = useCallback(() => setOpenDay(null), []);
  const closeForm = useCallback(() => setPlanForm(null), []);

  // A plan opens over the calendar with its own URL (DECISIONS: /homepage?plan=ID)
  const base = monthParam ? `/homepage?month=${monthParam}` : "/homepage";
  const planHref = (id: number) => `${base}${monthParam ? "&" : "?"}plan=${id}`;
  const closePlan = useCallback(() => router.push(base, { scroll: false }), [router, base]);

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
    for (const p of plans) if (p.plan_date) get(p.plan_date).plans.push(p);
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

      <button type="button" data-tour="make-plan" className="sq-btn sq-btn--primary" onClick={() => !demo && setPlanForm({})}>
        Make a plan
      </button>

      {/* Heatmap filter */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <select
            aria-label="Show overlap for"
            data-tour="overlap"
            value={filterValue}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "all") setFilter({ kind: "all" });
              else if (v === "friends") setFilter({ kind: "friends", ids: [] });
              else setFilter({ kind: "group", id: Number(v.slice(2)) });
            }}
            className="min-w-0 flex-1 rounded-full bg-white px-4 py-2 font-semibold"
          >
            <option value="all">Overlap: All friends</option>
            {groups.map((g) => (
              <option key={g.group_id} value={`g:${g.group_id}`}>
                Overlap: {g.name}
              </option>
            ))}
            <option value="friends">Overlap: Choose friends…</option>
          </select>
          <Legend />
        </div>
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
                  {shortName(f)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="sq-card !p-2 md:!p-3" data-tour="calendar">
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
            const myPlans = activePlans.filter(isMine);
            const cancelled = (day?.plans.length ?? 0) > activePlans.length;
            const label = [
              date,
              h >= 2 && `${h} friends free together`,
              day?.mine.length && "you're free",
              day?.friends.length && `${new Set(day.friends.map((s) => s.owner_id)).size} friends free`,
              myPlans.length && `${myPlans.length} of your plans`,
              activePlans.length > myPlans.length && `${activePlans.length - myPlans.length} plans you can join`,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={date}
                type="button"
                onClick={() => !demo && setOpenDay(date)}
                aria-label={label}
                data-tour={demo && date === demo.tourDay ? "free-day" : undefined}
                className={`relative flex aspect-square min-h-11 flex-col items-center justify-between rounded-xl p-1 text-[15px] transition hover:ring-2 hover:ring-blue/40 md:aspect-[4/3] md:p-1.5 ${
                  heatClass(h)
                } ${inMonth ? "" : "opacity-40"} ${date === today ? "ring-2 ring-navy" : ""}`}
              >
                <span className={`font-semibold ${past ? "text-muted" : ""}`}>{+date.slice(8)}</span>
                <span className="flex h-2 items-center gap-0.5" aria-hidden="true">
                  {day?.mine.length ? <span className="size-1.5 rounded-full bg-blue" /> : null}
                  {day?.friends.length ? <span className="size-1.5 rounded-full bg-violet" /> : null}
                  {myPlans.length ? <span className="size-1.5 rounded-full bg-pink" /> : null}
                  {activePlans.length > myPlans.length ? (
                    <span className="size-1.5 rounded-full border border-pink" />
                  ) : null}
                  {cancelled && !activePlans.length ? <span className="size-1.5 rounded-full bg-muted/40" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {upcoming.length > 0 && (
        <section className="space-y-2" aria-labelledby="upcoming-title">
          <h2 id="upcoming-title" className="sq-section">
            Upcoming plans
          </h2>
          <ul className="space-y-2">
            {upcoming.map((p) => (
              <li key={p.plan_id}>
                <Link href={planHref(p.plan_id)} scroll={false} className="sq-card flex items-center gap-3 !py-3">
                  <DateChip date={p.plan_date!} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{p.title}</span>
                    <span className="sq-muted block">{upcomingLine(p)}</span>
                  </span>
                  <span aria-hidden="true" className="text-xl">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {undated.length > 0 && (
        <section className="space-y-2">
          <h2 className="sq-section">No date yet</h2>
          <ul className="space-y-2">
            {undated.map((p) => (
              <li key={p.plan_id}>
                <Link href={planHref(p.plan_id)} scroll={false} className="sq-card flex items-center justify-between gap-3 !py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{p.title}</span>
                    <span className="sq-muted">{planLine(p)}</span>
                  </span>
                  <span aria-hidden="true" className="text-xl">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Below the calendar and the plans: the albums of past plans */}
      <Link href="/history" data-tour="memories" className="sq-card flex items-center justify-between gap-3 !py-3">
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-lavender text-[20px]">
            📸
          </span>
          <span className="font-bold">Memories</span>
        </span>
        <span aria-hidden="true" className="text-xl">›</span>
      </Link>

      {planForm && !demo && (
        <Overlay title="Make a plan" onClose={closeForm}>
          <PlanForm
            start={planForm}
            friends={friends}
            groups={groups}
            onCancel={closeForm}
            onSaved={(id) => {
              setPlanForm(null);
              setOpenDay(null);
              router.push(planHref(id), { scroll: false });
            }}
          />
        </Overlay>
      )}

      {openPlan && (
        <PlanPanel key={openPlan.plan_id} plan={openPlan} friends={friends} groups={groups} onClose={demo ? () => {} : closePlan} />
      )}
      {planNotFound && (
        <Overlay title="Plan not found" onClose={closePlan}>
          <p>This plan doesn&apos;t exist, or it isn&apos;t shared with you.</p>
        </Overlay>
      )}

      {openDay && !openPlan && !planForm && !demo && (
        <DayPanel
          date={openDay}
          today={today}
          friends={friends}
          groups={groups}
          day={byDay.get(openDay) ?? { mine: [], friends: [], plans: [], windows: [] }}
          onClose={closeDay}
          planHref={planHref}
          onMakePlan={setPlanForm}
        />
      )}
    </div>
  );
}


/** What the calendar's colors mean: behind a small ⓘ button, so it's there when needed */
function Legend() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-label="What the colors mean"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex size-10 items-center justify-center rounded-full bg-white text-muted hover:text-navy"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 7.5v.01" />
        </svg>
      </button>
      {open && (
        <ul
          aria-label="Legend"
          className="absolute top-full right-0 z-20 mt-2 w-60 space-y-2 rounded-[22px] bg-white p-4 text-[14px] font-semibold shadow-[0_12px_40px_rgba(29,43,83,0.25)] motion-safe:animate-[sq-menu-in_0.15s_ease-out]"
        >
          <li className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full bg-blue" /> You&apos;re free
          </li>
          <li className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full bg-violet" /> Friends free
          </li>
          <li className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full bg-pink" /> Your plan
          </li>
          <li className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full border border-pink" /> Plan you can join
          </li>
          <li className="flex items-center gap-2.5">
            <span className="h-3 w-5 rounded bg-[#A6E9CF]" /> 2+ friends free together
          </li>
        </ul>
      )}
    </div>
  );
}

/** "Tue 15 Dec · 19:00 · The bar" */
function upcomingLine(p: CalendarPlan) {
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${p.plan_date}T00:00:00Z`),
  );
  return [day, p.start_time ? hhmm(p.start_time) : "Time to be decided", p.location].filter(Boolean).join(" · ");
}

/** The day of the month on a small colored tile, like a calendar page */
function DateChip({ date }: { date: Ymd }) {
  const d = new Date(`${date}T00:00:00Z`);
  const month = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(d);
  return (
    <span aria-hidden="true" className="flex size-11 shrink-0 flex-col items-center justify-center rounded-2xl bg-pink text-white">
      <span className="text-[11px] leading-none font-bold uppercase">{month}</span>
      <span className="text-[18px] leading-tight font-extrabold">{d.getUTCDate()}</span>
    </span>
  );
}
