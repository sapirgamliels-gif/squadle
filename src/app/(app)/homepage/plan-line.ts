import { hhmm } from "@/lib/calendar";
import type { CalendarPlan } from "./types";

/** "Hosting · 20:00 · Pizza place" */
export function planLine(p: CalendarPlan) {
  const role = p.is_host
    ? "Hosting"
    : p.my_status === "confirmed"
      ? "Going"
      : p.my_status === "invited"
        ? "Invited"
        : p.my_status === "requested"
          ? "Asked to join"
          : "Open to join";
  return [p.status === "cancelled" ? "Cancelled" : role, p.start_time && hhmm(p.start_time), p.location]
    .filter(Boolean)
    .join(" · ");
}
