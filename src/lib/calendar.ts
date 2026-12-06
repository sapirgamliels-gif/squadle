// Month-calendar helpers. Dates are plain "YYYY-MM-DD" strings (the database's DATE),
// so no time zone shifts. "Today" is Israel's today. Weeks start on Sunday.

export type Ymd = string;

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (y: number, m: number, d: number): Ymd => `${y}-${pad(m)}-${pad(d)}`;

/** Today's date in Israel */
export function todayIL(): Ymd {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
}

/** Now in Israel, as "YYYY-MM-DD HH:MM" (sorts and compares as text) */
export function nowIL(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/** When a plan starts, Israel time: its date and time, or the start of the day without a time */
export const planStart = (date: Ymd, time: string | null) => `${date} ${(time ?? "00:00").slice(0, 5)}`;

/** Has the plan started? (DECISIONS: the album opens then) */
export const hasStarted = (date: Ymd | null, time: string | null, now = nowIL()) =>
  date !== null && planStart(date, time) <= now;

/** "2026-12" → { year, month }; anything else → the current month */
export function parseMonth(value: string | undefined | null, today = todayIL()) {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 2000 && +m[1] <= 2100) return { year: +m[1], month: +m[2] };
  return { year: +today.slice(0, 4), month: +today.slice(5, 7) };
}

export const monthKey = (year: number, month: number) => `${year}-${pad(month)}`;

export function addMonths(year: number, month: number, delta: number) {
  const i = year * 12 + (month - 1) + delta;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The weeks shown for a month: from the Sunday on/before the 1st to the Saturday on/after the last day */
export function monthGrid(year: number, month: number): Ymd[][] {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const start = Date.UTC(year, month - 1, 1 - firstWeekday);
  const total = Math.ceil((firstWeekday + daysIn(year, month)) / 7) * 7;
  const days: Ymd[] = [];
  for (let i = 0; i < total; i++) days.push(new Date(start + i * 86400000).toISOString().slice(0, 10));
  const weeks: Ymd[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return weeks;
}

export const monthLabel = (year: number, month: number) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );

/** "Friday, 12 December" */
export const dayLabel = (date: Ymd) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "18:00:00" → "18:00" */
export const hhmm = (time: string) => time.slice(0, 5);

/** "18:00" → minutes since midnight */
export const minutes = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3, 5);
export const fromMinutes = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** When the album opens, for people: "Tuesday 15 December at 20:00", or just the day without a time */
export const albumOpensLabel = (date: Ymd, time: string | null) =>
  time ? `${dayLabel(date)} at ${hhmm(time)}` : dayLabel(date);
