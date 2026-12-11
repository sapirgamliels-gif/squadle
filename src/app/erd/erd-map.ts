// Where each entity sits in the mini map and in the faint network behind the scene (x right, y down),
// and the friend color it's tinted with there. Presentation only.

export const FRIEND = { pink: "#F7457A", orange: "#FF8A1F", blue: "#2F6BFF", green: "#12B886" } as const;
type Tint = keyof typeof FRIEND;

export const MAP: Record<string, { x: number; y: number; tint: Tint }> = {
  USER: { x: 0, y: 0, tint: "pink" },
  FRIENDSHIP: { x: -9, y: 13, tint: "pink" },
  FRIEND_GROUP: { x: -17, y: -23, tint: "pink" },
  MEMBERSHIP: { x: -6, y: -22, tint: "pink" },
  FREE_SLOT: { x: -24, y: -8, tint: "green" },
  SLOT_FRIEND_SHARE: { x: -13, y: -9, tint: "green" },
  SLOT_SQUAD_SHARE: { x: -40, y: -15, tint: "green" },
  PLAN: { x: 46, y: 0, tint: "blue" },
  PARTICIPATION: { x: 23, y: -10, tint: "blue" },
  PLAN_FRIEND_SHARE: { x: 15, y: -17, tint: "blue" },
  PLAN_SQUAD_SHARE: { x: -5, y: -31, tint: "blue" },
  AVAILABILITY: { x: 29, y: -4, tint: "blue" },
  LOCATION_SUGGESTION: { x: 31, y: 3, tint: "green" },
  VOTE: { x: 17, y: 5, tint: "green" },
  PHOTO: { x: 22, y: 11, tint: "orange" },
  NOTE: { x: 19, y: 16, tint: "orange" },
  INVITATION: { x: -30, y: 11, tint: "orange" },
  LINK_PLAN_INVITE: { x: 4, y: 35, tint: "orange" },
  PENDING_PLAN_INVITE: { x: 5, y: 28, tint: "orange" },
  NOTIFICATION: { x: 14, y: 23, tint: "orange" },
};

const xs = Object.values(MAP).map((p) => p.x);
const ys = Object.values(MAP).map((p) => p.y);
export const MAP_BOUNDS = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
