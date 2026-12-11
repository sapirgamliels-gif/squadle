// Database row types (match supabase/migrations and docs/DSD.md)

/** My own profile row (from my_profile(): includes my email and phone) */
export type UserProfile = {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  avatar_url: string | null;
  created_at: string;
  /** Product tour progress (DECISIONS "Product tour"): null until finished or skipped */
  main_tour_completed_at: string | null;
  plan_tour_completed_at: string | null;
  /** The "Take the tour" card: how many visits showed it (0-2, 2: never again) and when it last did */
  tour_offer_count: number;
  tour_offer_seen_at: string | null;
};

/** Another person, as others see them (no email or phone) */
export type Person = Pick<UserProfile, "user_id" | "first_name" | "last_name" | "avatar_url">;

export type FriendshipStatus = "pending" | "accepted" | "declined";
export type Visibility = "all_friends" | "custom";
export type PlanStatus = "active" | "cancelled";
export type ParticipationStatus = "invited" | "requested" | "confirmed" | "declined" | "rejected" | "left";
export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "plan_invite"
  | "join_request"
  | "join_approved"
  | "join_rejected"
  | "plan_cancelled"
  | "plan_updated"
  | "participant_left"
  | "availability_marked"
  | "location_suggested"
  | "location_poll"
  | "location_decided"
  | "location_tie";
