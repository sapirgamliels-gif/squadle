// Where things go on the stage (1280 × 760, (0, 0) is its center). Presentation only.

import { linksOf, type Link } from "./erd-graph";
import { diamondSize, entityWidth, pillWidth } from "./erd-shapes";
import type { ErdAttr } from "./erd-types";

export const STAGE = { w: 1280, h: 760 };
const HALF = STAGE.w / 2;
const DECK_ROOM = 120; // space kept on the right for the deck peeking out behind the right entity
const PILL_GAP = 10; // pill ↔ entity edge
const DIA_GAP = 22; // pill ↔ diamond tip

/** Two entities, one line, a diamond in the middle, each (min,max) pill right next to its own entity */
export function pairLayout(link: Link) {
  const wl = entityWidth(link.me.entity);
  const wr = entityWidth(link.other.entity);
  const pl = pillWidth(link.me.card);
  const pr = pillWidth(link.other.card);
  const d = diamondSize(link.rel.verb);
  let lx = -400;
  let rx = Math.min(400, HALF - DECK_ROOM - wr / 2);
  // the pills never reach the diamond: make room between the two entities if the names are long
  const need = PILL_GAP + pl + DIA_GAP + d.w + DIA_GAP + pr + PILL_GAP;
  const short = need - (rx - wr / 2 - (lx + wl / 2));
  if (short > 0) {
    const left = Math.min(short, lx - wl / 2 - (-HALF + 24));
    lx -= left;
    rx += short - left;
  }
  const innerL = lx + wl / 2;
  const innerR = rx - wr / 2;
  return {
    lx,
    rx,
    wl,
    wr,
    dx: (innerL + PILL_GAP + pl + innerR - PILL_GAP - pr) / 2,
    pillL: innerL + PILL_GAP + pl / 2,
    pillR: innerR - PILL_GAP - pr / 2,
    pillY: -36,
    dia: d,
  };
}

/** The other entities of the current one, in the order the arrows bring them, for the deck (max 3) */
export function deckOf(cur: string, idx: number) {
  const ls = linksOf(cur);
  const front = ls[idx]?.other.entity;
  const order = [...ls.slice(idx + 1), ...ls.slice(0, idx)];
  const seen = new Set([front]);
  const out: { id: string; idx: number }[] = [];
  for (const l of order) {
    if (seen.has(l.other.entity)) continue;
    seen.add(l.other.entity);
    out.push({ id: l.other.entity, idx: ls.indexOf(l) });
    if (out.length === 3) break;
  }
  return out;
}

/** Deck card k (1..3): behind the right entity, peeking out above it, never over its label or body */
export function deckCard(rx: number, wr: number, k: number) {
  return { x: rx + 22 * k, y: -26 - 22 * k, s: 1 - 0.06 * k, w: wr };
}

export type AttrNode = { attr: ErdAttr; x: number; y: number; px: number; py: number; part: boolean; i: number };

/**
 * Attributes in a ring around the entity: every leaf gets the same slice, a composite sits in the middle
 * of its parts' slices and its parts branch out on a wider ring. With many attributes, every other one
 * sits a little further out, so neighbors never touch.
 */
export function attrLayout(attrs: ErdAttr[]): AttrNode[] {
  const leaves = (a: ErdAttr): number => (a.parts ? a.parts.reduce((n, p) => n + leaves(p), 0) : 1);
  const total = attrs.reduce((n, a) => n + leaves(a), 0);
  const step = (2 * Math.PI) / total;
  const rings = [
    { x: 330, y: 205 },
    { x: 480, y: 300 },
  ];
  const out: AttrNode[] = [];
  let ang = -Math.PI / 2 - (leaves(attrs[0]) * step) / 2;
  const place = (a: ErdAttr, depth: number, px: number, py: number, a0: number) => {
    const mid = a0 + (leaves(a) * step) / 2;
    const r = rings[Math.min(depth, rings.length - 1)];
    const alt = depth === 0 && !a.parts && attrs.length > 9 && out.length % 2 === 1 ? 1.16 : 1;
    const x = Math.cos(mid) * r.x * alt;
    const y = Math.sin(mid) * r.y * alt;
    out.push({ attr: a, x, y, px, py, part: depth > 0, i: out.length });
    let a1 = a0;
    for (const c of a.parts ?? []) {
      place(c, depth + 1, x, y, a1);
      a1 += leaves(c) * step;
    }
  };
  for (const a of attrs) {
    place(a, 0, 0, 0, ang);
    ang += leaves(a) * step;
  }
  return out;
}
