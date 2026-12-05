// Database row types (match supabase/migrations)

export type UserProfile = {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type FriendshipStatus = "pending" | "accepted" | "rejected";
export type CoordinationStatus = "open" | "closed" | "cancelled";
export type SlotStatus = "open" | "taken" | "cancelled" | "expired";
export type SlotVisibility = "all_friends" | "custom";
export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type MeetingStatus = "scheduled" | "happened" | "cancelled";
export type Rsvp = "pending" | "going" | "maybe" | "not_going";
export type DayPart = "morning" | "noon" | "evening";
export type GroupRole = "admin" | "member";

/** Display labels for status values (spec section 6) */
export const LABELS = {
  friendship: { pending: "Pending", accepted: "Friends", rejected: "Declined" },
  coordination: { open: "Open", closed: "Closed", cancelled: "Cancelled" },
  slot: { open: "Open", taken: "Taken", cancelled: "Cancelled", expired: "Expired" },
  request: { pending: "Pending", approved: "Accepted", rejected: "Declined", cancelled: "Cancelled" },
  meeting: { scheduled: "On", happened: "Happened", cancelled: "Cancelled" },
  rsvp: { pending: "No reply yet", going: "Going", maybe: "Maybe", not_going: "Can't make it" },
  dayPart: { morning: "Morning", noon: "Afternoon", evening: "Evening" },
  role: { admin: "Admin", member: "Member" },
} as const;
