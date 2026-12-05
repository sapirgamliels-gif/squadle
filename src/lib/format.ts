// תאריכים בפורמט ישראלי (dd/mm/yyyy), שבוע שמתחיל ביום ראשון

const TZ = "Asia/Jerusalem";

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("he-IL", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(typeof value === "string" ? new Date(value) : value);
}

export function formatWeekday(value: string | Date) {
  return new Intl.DateTimeFormat("he-IL", { timeZone: TZ, weekday: "long" }).format(
    typeof value === "string" ? new Date(value) : value,
  );
}

export function fullName(u: { first_name: string; last_name: string }) {
  return `${u.first_name} ${u.last_name}`.trim();
}

export function initials(u: { first_name: string; last_name: string }) {
  return ((u.first_name[0] ?? "") + (u.last_name[0] ?? "")).toUpperCase() || "?";
}
