// Overlap detection (SPEC 3.1): when are 2 or more of the selected friends free at the same time?
// Computed on the fly from free slots, never stored (DECISIONS: no derived values in the database).
import { fromMinutes, minutes, type Ymd } from "./calendar";

export type SlotLike = { owner_id: string; slot_date: Ymd; start_time: string; end_time: string };

export type OverlapWindow = { start: string; end: string; people: string[] };

/**
 * The windows on one day when at least `min` of the given people are free together.
 * Neighbouring pieces with the same people are merged. A person's own slots never overlap.
 */
export function overlapWindows(slots: SlotLike[], people: Set<string>, min = 2): OverlapWindow[] {
  const events: { at: number; who: string; delta: 1 | -1 }[] = [];
  for (const s of slots) {
    if (!people.has(s.owner_id)) continue;
    events.push({ at: minutes(s.start_time), who: s.owner_id, delta: 1 });
    events.push({ at: minutes(s.end_time), who: s.owner_id, delta: -1 });
  }
  // Ends before starts at the same minute: back-to-back slots don't count as overlapping
  events.sort((a, b) => a.at - b.at || a.delta - b.delta);

  const free = new Map<string, number>();
  const windows: OverlapWindow[] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    free.set(e.who, (free.get(e.who) ?? 0) + e.delta);
    if (free.get(e.who) === 0) free.delete(e.who);
    const next = events[i + 1];
    if (!next || next.at === e.at) continue;
    if (free.size >= min) {
      const who = [...free.keys()].sort();
      const last = windows[windows.length - 1];
      if (last && last.end === fromMinutes(e.at) && last.people.join() === who.join()) last.end = fromMinutes(next.at);
      else windows.push({ start: fromMinutes(e.at), end: fromMinutes(next.at), people: who });
    }
  }
  return windows;
}

/** Heat for a day: the most selected people free at the same moment (0 when fewer than 2) */
export const heat = (windows: OverlapWindow[]) => windows.reduce((max, w) => Math.max(max, w.people.length), 0);
