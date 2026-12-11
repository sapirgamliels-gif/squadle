"use client";

import { GROUPS, LAYOUT } from "./erd-layout";
import { ENTITIES, RELATIONSHIPS } from "./erd-model";
import type { ErdAttr } from "./erd-types";

/** The side panel for an open entity: each attribute with a one-line meaning, and its relationships */
export function ErdPanel({ entity, onClose }: { entity: string; onClose: () => void }) {
  const e = ENTITIES.find((x) => x.id === entity)!;
  const rels = RELATIONSHIPS.filter((r) => r.a.entity === entity || r.b.entity === entity);
  return (
    <aside
      aria-label={`${entity} attributes`}
      className="absolute bottom-6 right-6 top-6 flex w-[380px] flex-col overflow-hidden rounded-[22px] bg-white shadow-xl"
    >
      <div className="border-b border-sky px-5 py-4" style={{ borderTop: `6px solid ${GROUPS[LAYOUT[entity].group].color}` }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[22px] leading-tight">{entity}</h2>
            <p className="text-[14px] text-muted">{e.description}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-[22px] leading-none text-muted hover:text-navy">
            ×
          </button>
        </div>
        <p className="mt-2 text-[13px] text-muted">
          Table <code className="font-mono">{e.table}</code>
          {e.detail && " · detail entity: replaces an M:N relationship, its key is both entities' keys"}
        </p>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <ul className="space-y-2.5">
          {e.attrs.map((a) => (
            <AttrItem key={a.name} attr={a} />
          ))}
        </ul>
        {e.dsdOnly && (
          <p className="rounded-2xl bg-lavender px-3 py-2 text-[13px]">
            In the DSD only: <code className="font-mono">{e.dsdOnly.join(", ")}</code>, a surrogate code for the same key.
          </p>
        )}
        <div>
          <h3 className="mb-1.5 text-[15px] font-bold">Relationships ({rels.length})</h3>
          <ul className="space-y-1.5 text-[13px]">
            {rels.map((r) => (
              <li key={r.id}>
                <span className="font-semibold italic">{r.verb}</span>{" "}
                <span className="font-mono">
                  {r.a.entity} {r.a.card} – {r.b.card} {r.b.entity}
                </span>
                <span className="block text-muted">
                  {r.readA}. {r.readB}.
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}

function AttrItem({ attr, depth = 0 }: { attr: ErdAttr; depth?: number }) {
  const tag = { key: "Primary key", derived: "Derived, not stored", composite: "Composite", plain: null }[attr.kind];
  return (
    <li style={{ marginLeft: depth * 14 }}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className={`font-mono text-[14px] ${attr.kind === "key" ? "font-bold underline underline-offset-2" : "font-semibold"}`}>
          {attr.name}
        </span>
        {tag && (
          <span
            className={`rounded-full px-2 py-px text-[11px] font-bold ${attr.kind === "derived" ? "border border-dashed border-navy" : "bg-sky"}`}
          >
            {tag}
          </span>
        )}
      </div>
      {attr.meaning && <p className="text-[13px] leading-snug">{attr.meaning}</p>}
      <p className="font-mono text-[11.5px] text-muted">
        {attr.kind === "derived" ? `computed: ${attr.derivedFrom}` : !attr.parts && attr.source?.join(", ")}
      </p>
      {attr.parts && (
        <ul className="mt-1 space-y-1">
          {attr.parts.map((p) => (
            <AttrItem key={p.name} attr={p} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
