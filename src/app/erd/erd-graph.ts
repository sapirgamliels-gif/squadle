// Reading the model for the page: who an entity is related to, and which M:N a detail entity replaces.
// Presentation only: everything comes from erd-model.ts (docs/ERD.md).

import { ENTITIES, RELATIONSHIPS } from "./erd-model";
import { MN_NAMES } from "./erd-mn-names";
import type { ErdEntity, ErdRelationship } from "./erd-types";

export const ENTITY: Record<string, ErdEntity> = Object.fromEntries(ENTITIES.map((e) => [e.id, e]));

/** One relationship seen from one of its entities: "me" on the left, "other" on the right */
export type Link = {
  rel: ErdRelationship;
  me: { entity: string; card: string };
  other: { entity: string; card: string };
};

export function linksOf(id: string): Link[] {
  return RELATIONSHIPS.flatMap((rel) => {
    const out: Link[] = [];
    if (rel.a.entity === id) out.push({ rel, me: rel.a, other: rel.b });
    else if (rel.b.entity === id) out.push({ rel, me: rel.b, other: rel.a });
    return out;
  });
}

/** Where to start on an entity: the first relationship that doesn't lead back to where we came from */
export function startIndex(id: string, from?: string) {
  const i = linksOf(id).findIndex((l) => l.other.entity !== from);
  return Math.max(0, i);
}

const isMany = (card: string) => card.endsWith("N)");

/**
 * The M:N a detail entity replaces: its two parents (the entities it holds a (1,1) link to).
 * In the course convention the (min,max) next to X in the M:N is how many X go with one Y,
 * which is the detail entity's (min,max) toward Y.
 */
export function manyToMany(detailId: string) {
  const parents = linksOf(detailId).filter((l) => l.other.card === "(1,1)" && isMany(l.me.card));
  if (!ENTITY[detailId]?.detail || parents.length !== 2) return null;
  const name = MN_NAMES[detailId];
  // read left to right as docs/ERD.md names it ("USER takes part in PLAN")
  const [p, q] = parents[0].other.entity === name?.left ? parents : [parents[1], parents[0]];
  return {
    verb: name?.verb ?? "",
    left: { entity: p.other.entity, card: q.me.card, via: p },
    right: { entity: q.other.entity, card: p.me.card, via: q },
  };
}

/** The key attributes of an entity (for a detail entity: the combined key) */
export const keysOf = (id: string) => ENTITY[id].attrs.filter((a) => a.kind === "key");
