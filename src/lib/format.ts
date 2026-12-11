// Dates in Israeli day-first order (dd/mm/yyyy); the week starts on Sunday

const TZ = "Asia/Jerusalem";

const toDate = (value: string | Date) => (typeof value === "string" ? new Date(value) : value);

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(
    toDate(value),
  );
}

/** e.g. "Fri 20:30" — the short form used across the app */
export function formatDayTime(value: string | Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(toDate(value));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("hour")}:${get("minute")}`;
}

export function fullName(u: { first_name: string; last_name: string }) {
  return `${u.first_name} ${u.last_name}`.trim();
}

/** "Dana K.": first name and last initial, where a full name doesn't fit (chips, columns, "Dana K.'s idea") */
export function shortName(u: { first_name: string; last_name: string }) {
  const initial = u.last_name.trim().charAt(0).toUpperCase();
  return initial ? `${u.first_name.trim()} ${initial}.` : u.first_name.trim();
}

/**
 * Friend Groups are called "squads" in the app (DECISIONS). Some messages come from the database
 * rules, which still say "group": they're shown with the app's word.
 */
export const squadWords = (message: string) => message.replace(/\bgroups\b/g, "squads").replace(/\bgroup\b/g, "squad");
