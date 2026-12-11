// Where things go on the ERD page: diamonds, (min,max) labels and unfolded attributes. Pure functions, no 3D code.
import { LAYOUT, PAIR_OFFSET } from "./erd-layout";
import type { ErdAttr, ErdRelationship } from "./erd-types";

export type P2 = { x: number; z: number };

/** The blocks' height; each block's width and depth are in LAYOUT */
export const BOX_H = 0.8;
/** A diamond's size (x, z) */
export const DIAMOND = { w: 3.6, d: 1.6 };

export const pos = (entity: string): P2 => LAYOUT[entity];

/** The whole diagram's extent, for framing the camera */
export function bounds() {
  const all = Object.values(LAYOUT);
  return {
    minX: Math.min(...all.map((p) => p.x - p.w / 2)),
    maxX: Math.max(...all.map((p) => p.x + p.w / 2)),
    minZ: Math.min(...all.map((p) => p.z - p.d / 2)),
    maxZ: Math.max(...all.map((p) => p.z + p.d / 2)),
  };
}

/** The diamond sits halfway between its two entities; a second relationship between the same pair moves aside */
export function diamondPos(rel: ErdRelationship, all: ErdRelationship[]): P2 {
  const a = pos(rel.a.entity);
  const b = pos(rel.b.entity);
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const same = all.filter(
    (r) =>
      (r.a.entity === rel.a.entity && r.b.entity === rel.b.entity) ||
      (r.a.entity === rel.b.entity && r.b.entity === rel.a.entity),
  );
  if (same.length < 2) return mid;
  // Measured along A→B of the first relationship of the pair, so both move to opposite sides
  const first = same[0];
  const fa = pos(first.a.entity);
  const fb = pos(first.b.entity);
  const dx = fb.x - fa.x;
  const dz = fb.z - fa.z;
  const len = Math.hypot(dx, dz) || 1;
  const k = same.indexOf(rel) - (same.length - 1) / 2;
  return { x: mid.x + (-dz / len) * PAIR_OFFSET * 2 * k, z: mid.z + (dx / len) * PAIR_OFFSET * 2 * k };
}

/**
 * The (min,max) label for one side: on that side's own line between the block and the diamond (out from the block,
 * so the labels around a busy block spread apart), moved a little to the side of the line so it doesn't sit on it.
 */
export function cardinalityPos(id: string, diamond: P2): P2 {
  const entity = LAYOUT[id];
  const dx = diamond.x - entity.x;
  const dz = diamond.z - entity.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  // Distance from the block's center to its edge in this direction
  const edge = Math.min(
    Math.abs(ux) > 1e-6 ? entity.w / 2 / Math.abs(ux) : Infinity,
    Math.abs(uz) > 1e-6 ? entity.d / 2 / Math.abs(uz) : Infinity,
  );
  const room = len - edge - DIAMOND.w / 2;
  const along = edge + Math.max(1, Math.min(room - 1, room * 0.42));
  return { x: entity.x + ux * along - uz * 0.6, z: entity.z + uz * along + ux * 0.6 };
}

export type AttrNode = {
  key: string;
  attr: ErdAttr;
  /** Where the ellipse sits */
  at: P2;
  /** What its line goes to: the entity, or the composite attribute it's a part of */
  from: P2;
  depth: number;
};

/**
 * The attributes of a selected entity, unfolded around it: the top level on an oval around the block, and the parts of
 * a composite attribute fanned out further along the same direction.
 */
export function attributeLayout(id: string, attrs: ErdAttr[]): AttrNode[] {
  const center = LAYOUT[id];
  const nodes: AttrNode[] = [];
  const n = attrs.length;
  const rz = center.d / 2 + 3 + n * 0.25;
  const rx = center.w / 2 + rz * 1.5;
  attrs.forEach((attr, i) => {
    const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const at = { x: center.x + Math.cos(angle) * rx, z: center.z + Math.sin(angle) * rz };
    nodes.push({ key: attr.name, attr, at, from: center, depth: 0 });
    if (attr.parts) fan(nodes, attr.parts, at, angle, attr.name, 1);
  });
  return nodes;
}

function fan(nodes: AttrNode[], parts: ErdAttr[], parent: P2, angle: number, key: string, depth: number) {
  const step = 0.42 / depth;
  parts.forEach((part, j) => {
    const a = angle + (j - (parts.length - 1) / 2) * step;
    const r = 3.4;
    const at = { x: parent.x + Math.cos(a) * r * 1.8, z: parent.z + Math.sin(a) * r };
    nodes.push({ key: `${key}.${part.name}`, attr: part, at, from: parent, depth });
    if (part.parts) fan(nodes, part.parts, at, a, `${key}.${part.name}`, depth + 1);
  });
}
