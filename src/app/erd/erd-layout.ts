// Where each entity sits on the ERD page (top view: x right, z down), and its color group.
// Placed by a search that keeps lines from crossing and labels from overlapping: change with care.

export const GROUPS = {
  pink: { color: "#F7457A", label: "People and squads" },
  green: { color: "#12B886", label: "Free time" },
  blue: { color: "#2F6BFF", label: "Plans" },
  violet: { color: "#7B5CFF", label: "Places and albums" },
  orange: { color: "#FF8A1F", label: "Invitations and notifications" },
} as const;

export type GroupId = keyof typeof GROUPS;

/** x, z: the block's center; w, d: its size (the hubs USER and PLAN are bigger, so their many lines spread out) */
export const LAYOUT: Record<string, { x: number; z: number; w: number; d: number; group: GroupId }> = {
  USER: { x: 0.0, z: 0.0, w: 7.0, d: 3.6, group: "pink" },
  FRIENDSHIP: { x: -8.9, z: 12.9, w: 4.0, d: 1.6, group: "pink" },
  FRIEND_GROUP: { x: -16.8, z: -23.3, w: 4.2, d: 1.6, group: "pink" },
  MEMBERSHIP: { x: -6.3, z: -22.4, w: 4.0, d: 1.6, group: "pink" },
  FREE_SLOT: { x: -24.3, z: -7.9, w: 4.0, d: 1.6, group: "green" },
  SLOT_FRIEND_SHARE: { x: -12.9, z: -8.8, w: 5.6, d: 1.6, group: "green" },
  SLOT_SQUAD_SHARE: { x: -44.2, z: -15.2, w: 5.3, d: 1.6, group: "green" },
  PLAN: { x: 51.4, z: 0.1, w: 6.4, d: 7.5, group: "blue" },
  PARTICIPATION: { x: 22.6, z: -9.5, w: 4.5, d: 1.6, group: "blue" },
  PLAN_FRIEND_SHARE: { x: 15.2, z: -16.7, w: 5.6, d: 1.6, group: "blue" },
  PLAN_SQUAD_SHARE: { x: -4.6, z: -30.9, w: 5.3, d: 1.6, group: "blue" },
  AVAILABILITY: { x: 28.8, z: -4.4, w: 4.2, d: 1.6, group: "blue" },
  LOCATION_SUGGESTION: { x: 30.7, z: 2.6, w: 6.1, d: 1.6, group: "violet" },
  VOTE: { x: 17.1, z: 4.7, w: 4.0, d: 1.6, group: "violet" },
  PHOTO: { x: 22.0, z: 10.9, w: 4.0, d: 1.6, group: "violet" },
  NOTE: { x: 18.9, z: 15.8, w: 4.0, d: 1.6, group: "violet" },
  INVITATION: { x: -29.7, z: 10.7, w: 4.0, d: 1.6, group: "orange" },
  LINK_PLAN_INVITE: { x: 4.4, z: 40.8, w: 5.3, d: 1.6, group: "orange" },
  PENDING_PLAN_INVITE: { x: 5.1, z: 33.9, w: 6.1, d: 1.6, group: "orange" },
  NOTIFICATION: { x: 14.5, z: 22.9, w: 4.2, d: 1.6, group: "orange" },
};

/** Two relationships between the same two entities: their diamonds move apart sideways by this much */
export const PAIR_OFFSET = 2.0;
