// Squadle brand tokens for use in code (Brand Guidelines v1, section 7)

export const squadle = {
  colors: {
    navy: "#1D2B53",
    sky: "#E6EEFF",
    lavender: "#EEEAFF",
    aubergine: "#3A1F4B",
    white: "#FFFFFF",
    muted: "#4E5A7E",
    friends: {
      pink: { bg: "#F7457A", text: "#FFFFFF" },
      orange: { bg: "#FF8A1F", text: "#1D2B53" },
      blue: { bg: "#2F6BFF", text: "#FFFFFF" },
      violet: { bg: "#7B5CFF", text: "#FFFFFF" },
      green: { bg: "#12B886", text: "#1D2B53" },
    },
  },
  radius: { card: 22, pill: 999 },
} as const;

export type FriendColor = { bg: string; text: string };

const FRIEND_COLORS: FriendColor[] = Object.values(squadle.colors.friends);

/** A fixed color for each friend, by their position in the group */
export const friendColor = (index: number): FriendColor => FRIEND_COLORS[index % FRIEND_COLORS.length];

/** The tour's demo friends each get their own color (src/lib/demo-data.ts) */
const DEMO_COLORS: Record<string, FriendColor> = {
  "demo-maya": squadle.colors.friends.pink,
  "demo-noam": squadle.colors.friends.orange,
  "demo-tal": squadle.colors.friends.violet,
  "demo-yoni": squadle.colors.friends.green,
};

/** A stable color for a user outside a group context, derived from their id */
export function colorForId(id: string): FriendColor {
  if (DEMO_COLORS[id]) return DEMO_COLORS[id];
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return friendColor(hash);
}
