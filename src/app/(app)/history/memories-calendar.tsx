"use client";

import Link from "next/link";
import { useState } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { WEEKDAYS, dayLabel, hhmm, monthLabel, type Ymd } from "@/lib/calendar";

export type Memory = {
  plan_id: number;
  title: string;
  plan_date: Ymd;
  start_time: string | null;
  location: string | null;
  photos: number;
  /** A signed link to one of its photos, if it has any */
  cover: string | null;
};

/**
 * Memories as a month calendar (DECISIONS "Memories"): a day with a memory shows a photo from it as
 * its background (several plans that day: the first one's photo and a "+N" badge); no photos: 📸.
 * Tapping the day opens its album, or, with several plans, a short list to pick one.
 */
export function MemoriesCalendar({
  year,
  month,
  weeks,
  today,
  prevMonth,
  nextMonth,
  byDay,
}: {
  year: number;
  month: number;
  weeks: Ymd[][];
  today: Ymd;
  prevMonth: string;
  nextMonth: string;
  /** The memories of each day in the grid, first one first */
  byDay: Record<Ymd, Memory[]>;
}) {
  const [picking, setPicking] = useState<Ymd | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="sq-section">{monthLabel(year, month)}</h2>
        <div className="flex items-center gap-1.5">
          <Link href={`/history?month=${prevMonth}`} aria-label="Previous month" className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold">
            ‹
          </Link>
          <Link href={`/history?month=${nextMonth}`} aria-label="Next month" className="flex size-10 items-center justify-center rounded-full bg-white text-2xl leading-none font-bold">
            ›
          </Link>
        </div>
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
            const inMonth = +date.slice(5, 7) === month;
            const memories = inMonth ? (byDay[date] ?? []) : [];
            const cell = `relative flex aspect-square min-h-11 flex-col items-center justify-between overflow-hidden rounded-xl p-1 text-[15px] md:aspect-[4/3] md:p-1.5 ${
              inMonth ? "" : "opacity-40"
            } ${date === today ? "ring-2 ring-navy" : ""}`;
            if (memories.length === 0)
              return (
                <div key={date} className={cell}>
                  <span className="font-semibold text-muted">{+date.slice(8)}</span>
                </div>
              );

            const [first] = memories;
            const more = memories.length - 1;
            const label = `${dayLabel(date)}: ${memories.map((m) => m.title).join(", ")}`;
            const face = (
              <>
                {first.cover ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={first.cover} alt="" className="absolute inset-0 size-full object-cover" />
                    {/* Keeps the day number readable on any photo */}
                    <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-navy/55 via-navy/10 to-transparent" />
                  </>
                ) : (
                  <span aria-hidden="true" className="absolute inset-0 bg-lavender" />
                )}
                <span className={`relative font-bold ${first.cover ? "text-white [text-shadow:0_1px_3px_rgba(29,43,83,0.7)]" : ""}`}>
                  {+date.slice(8)}
                </span>
                {!first.cover && (
                  <span aria-hidden="true" className="relative text-[13px] leading-none md:text-[16px]">
                    📸
                  </span>
                )}
                {more > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0.5 bottom-0.5 rounded-full bg-white px-1.5 text-[11px] leading-[16px] font-extrabold text-navy shadow md:right-1 md:bottom-1"
                  >
                    +{more}
                  </span>
                )}
              </>
            );
            return memories.length === 1 ? (
              <Link key={date} href={`/album/${first.plan_id}`} aria-label={label} className={`${cell} transition hover:brightness-95`}>
                {face}
              </Link>
            ) : (
              <button key={date} type="button" aria-label={label} onClick={() => setPicking(date)} className={`${cell} transition hover:brightness-95`}>
                {face}
              </button>
            );
          })}
        </div>
      </div>

      {picking && (
        <BottomSheet title={dayLabel(picking)} onClose={() => setPicking(null)}>
          <ul className="space-y-2">
            {(byDay[picking] ?? []).map((m) => (
              <li key={m.plan_id}>
                <Link href={`/album/${m.plan_id}`} className="flex items-center gap-3 rounded-2xl bg-sky p-2.5 hover:brightness-[0.98]">
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lavender text-[20px]">
                    {m.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.cover} alt="" className="size-full object-cover" />
                    ) : (
                      <span aria-hidden="true">📸</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{m.title}</span>
                    <span className="sq-muted block truncate">
                      {[m.start_time && hhmm(m.start_time), m.location, m.photos === 1 ? "1 photo" : `${m.photos} photos`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-muted">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </BottomSheet>
      )}
    </div>
  );
}
