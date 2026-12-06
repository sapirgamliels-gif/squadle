/**
 * The homepage heatmap filter (DECISIONS: all friends, a Friend Group, or chosen friends),
 * remembered in a cookie so it's still there after a reload. The page reads it on the
 * server, so the calendar renders with it straight away (no flash of "All friends").
 * The cookie holds the user's id too, so another account on the same browser starts fresh.
 */
export type OverlapFilter = { kind: "all" } | { kind: "group"; id: number } | { kind: "friends"; ids: string[] };

export const OVERLAP_COOKIE = "sq_overlap";
const YEAR = 60 * 60 * 24 * 365;

export function readOverlapFilter(raw: string | undefined, me: string): OverlapFilter {
  try {
    const v = JSON.parse(decodeURIComponent(raw ?? ""));
    if (v?.u !== me) return { kind: "all" };
    if (v.k === "group" && Number.isInteger(v.id)) return { kind: "group", id: v.id };
    if (v.k === "friends" && Array.isArray(v.ids)) {
      return { kind: "friends", ids: v.ids.filter((x: unknown): x is string => typeof x === "string").slice(0, 200) };
    }
  } catch {}
  return { kind: "all" };
}

export function saveOverlapFilter(f: OverlapFilter, me: string) {
  const v = f.kind === "group" ? { u: me, k: "group", id: f.id } : f.kind === "friends" ? { u: me, k: "friends", ids: f.ids } : { u: me, k: "all" };
  document.cookie = `${OVERLAP_COOKIE}=${encodeURIComponent(JSON.stringify(v))}; Path=/homepage; Max-Age=${YEAR}; SameSite=Lax`;
}

/** Drops a group or friends that are gone (group deleted, friendship ended) */
export function validOverlapFilter(f: OverlapFilter, groupIds: number[], friendIds: string[]): OverlapFilter {
  if (f.kind === "group") return groupIds.includes(f.id) ? f : { kind: "all" };
  if (f.kind === "friends") return { kind: "friends", ids: f.ids.filter((id) => friendIds.includes(id)) };
  return f;
}
