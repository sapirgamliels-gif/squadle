// Plans (COORDINATIONS in the DSD): dates, day parts and the overlap map (F11–F15)
import type { DayPart } from "@/lib/types";

export const DAY_PARTS: DayPart[] = ["morning", "noon", "evening"];

/** A suggested start time when the organizer picks a slot */
export const DEFAULT_START: Record<DayPart, string> = { morning: "10:00", noon: "13:00", evening: "20:00" };

const TZ = "Asia/Jerusalem";

/** Today in Israel, as YYYY-MM-DD */
export function todayIL(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** YYYY-MM-DD plus n days */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (both YYYY-MM-DD) */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Every date from start to end, inclusive */
export function datesInRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end && out.length < 62; d = addDays(d, 1)) out.push(d);
  return out;
}

/** "Thu 10/12" */
export function formatDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(d);
  return `${weekday} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** "10/12 – 17/12" */
export function formatRange(start: string, end: string): string {
  const short = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return start === end ? short(start) : `${short(start)} – ${short(end)}`;
}

export const slotKey = (date: string, part: DayPart) => `${date}|${part}`;

export type Mark = { user_id: string; slot_date: string; day_part: DayPart };

export type SlotCount = { date: string; part: DayPart; free: string[] };

/**
 * F13: the overlap map, a count of marks per (date, day part). Only marks of
 * current members count. Returns every slot in the range (empty ones too).
 */
export function overlapMap(dates: string[], marks: Mark[], memberIds: Set<string>): Map<string, SlotCount> {
  const map = new Map<string, SlotCount>();
  for (const date of dates) for (const part of DAY_PARTS) map.set(slotKey(date, part), { date, part, free: [] });
  for (const m of marks) {
    if (!memberIds.has(m.user_id)) continue;
    map.get(slotKey(m.slot_date, m.day_part))?.free.push(m.user_id);
  }
  return map;
}

/** F13: the three best slots, most people first, then earliest */
export function bestSlots(map: Map<string, SlotCount>, fromDate: string, n = 3): SlotCount[] {
  const order = (p: DayPart) => DAY_PARTS.indexOf(p);
  return [...map.values()]
    .filter((s) => s.free.length > 0 && s.date >= fromDate)
    .sort((a, b) => b.free.length - a.free.length || a.date.localeCompare(b.date) || order(a.part) - order(b.part))
    .slice(0, n);
}
