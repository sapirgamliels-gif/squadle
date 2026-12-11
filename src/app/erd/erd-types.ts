// Types for the ERD page's model (docs/ERD.md)

export type AttrKind = "key" | "plain" | "derived" | "composite";

export type ErdAttr = {
  name: string;
  kind: AttrKind;
  /** One line: what it means */
  meaning: string;
  /** The real columns it comes from (table.column); none for a derived attribute */
  source?: string[];
  /** A derived attribute: how it's computed (it's never stored) */
  derivedFrom?: string;
  /** A composite attribute's parts */
  parts?: ErdAttr[];
};

export type ErdEntity = {
  id: string;
  /** The real table */
  table: string;
  /** A detail (associative) entity, replacing an M:N relationship */
  detail: boolean;
  description: string;
  attrs: ErdAttr[];
  /** Surrogate columns that exist only in the DSD (decision 1 in docs/ERD.md) */
  dsdOnly?: string[];
};

export type ErdSide = { entity: string; card: string };

export type ErdRelationship = {
  id: string;
  verb: string;
  a: ErdSide;
  b: ErdSide;
  /** The sentence that explains the (min,max) next to side A, then side B */
  readA: string;
  readB: string;
  /** The foreign key that implements it (table.column) */
  fk: string;
  attrs?: ErdAttr[];
};
