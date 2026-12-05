// טיפוסי השורות של בסיס הנתונים (תואם ל-supabase/migrations)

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

/** תוויות בעברית לערכי הסטטוסים (סעיף 6 באפיון) */
export const LABELS = {
  friendship: { pending: "ממתינה", accepted: "מאושרת", rejected: "נדחתה" },
  coordination: { open: "פתוח", closed: "נסגר", cancelled: "בוטל" },
  slot: { open: "פתוח", taken: "נתפס", cancelled: "בוטל", expired: "פג תוקף" },
  request: { pending: "ממתינה", approved: "אושרה", rejected: "נדחתה", cancelled: "בוטלה" },
  meeting: { scheduled: "נקבע", happened: "התקיים", cancelled: "בוטל" },
  rsvp: { pending: "טרם השיב", going: "מגיע", maybe: "אולי", not_going: "לא מגיע" },
  dayPart: { morning: "בוקר", noon: "צהריים", evening: "ערב" },
  role: { admin: "מנהל", member: "חבר" },
} as const;
