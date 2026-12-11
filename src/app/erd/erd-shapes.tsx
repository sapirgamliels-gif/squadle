// The Chen shapes, each a thick slab placed at (x, y) from the stage's center. Sizes come from measuring the text,
// so every shape fits its name.

import type { CSSProperties, ReactNode } from "react";
import { ENTITY } from "./erd-graph";
import type { ErdAttr } from "./erd-types";

let ctx: CanvasRenderingContext2D | null = null;
/** Width of a text in the page's font (Figtree), in px */
export function textWidth(text: string, size: number, weight = 700) {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * size * 0.62;
  ctx.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return ctx.measureText(text).width;
}

export const entityWidth = (id: string) => textWidth(id, 26) + 0.3 * id.length + 72 + 6;
export const pillWidth = (card: string) => textWidth(card, 17) + 26;

/** A relationship's name inside its diamond: one line, or two when it has three words or more */
export function diamondLines(verb: string) {
  const w = verb.split(" ");
  if (w.length < 3) return [verb];
  let best = 1;
  const diff = (k: number) => Math.abs(w.slice(0, k).join(" ").length - w.slice(k).join(" ").length);
  for (let k = 2; k < w.length; k++) if (diff(k) < diff(best)) best = k;
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}
export function diamondSize(verb: string) {
  const ls = diamondLines(verb);
  const w = Math.max(...ls.map((l) => textWidth(l, 19))) * 1.55 + 70;
  return { w, h: Math.max(96, w * 0.5), ls };
}

export const at = (x: number, y: number, s = 1, extra?: CSSProperties) =>
  ({ "--x": x, "--y": y, "--s": s, ...extra }) as CSSProperties;

type NodeProps = { x: number; y: number; s?: number; className?: string; style?: CSSProperties };

export function Entity({
  id,
  onClick,
  side,
  ...p
}: NodeProps & { id: string; onClick?: () => void; side?: string }) {
  const detail = ENTITY[id]?.detail;
  return (
    <button
      type="button"
      className={`erd-node erd-ent ${detail ? "is-detail" : ""} ${p.className ?? ""}`}
      style={at(p.x, p.y, p.s, p.style)}
      onClick={onClick}
      data-erd-entity={id}
      data-erd-side={side}
    >
      {id}
    </button>
  );
}

export function Diamond({ verb, ...p }: NodeProps & { verb: string }) {
  const { w, h, ls } = diamondSize(verb);
  return (
    <div
      className={`erd-node erd-dia ${p.className ?? ""}`}
      style={at(p.x, p.y, p.s, { width: w, height: h, ...p.style })}
      data-erd-rel={verb}
    >
      <svg width={w} height={h + 10} viewBox={`0 0 ${w} ${h + 10}`} aria-hidden="true">
        <polygon points={`0,${h / 2 + 8} ${w / 2},8 ${w},${h / 2 + 8} ${w / 2},${h + 8}`} fill="#C42A5A" />
        <polygon points={`0,${h / 2} ${w / 2},0 ${w},${h / 2} ${w / 2},${h}`} fill="#F7457A" />
      </svg>
      <span>
        {ls.map((l, i) => (
          <span key={i} style={{ display: "block" }}>
            {l}
          </span>
        ))}
      </span>
    </div>
  );
}

export function Pill({ card, ...p }: NodeProps & { card: string }) {
  return (
    <div className={`erd-node erd-pill ${p.className ?? ""}`} style={at(p.x, p.y, p.s, p.style)} data-erd-card={card}>
      {card}
    </div>
  );
}

export function Ellipse({ attr, part, ...p }: NodeProps & { attr: ErdAttr; part?: boolean }) {
  const kind = attr.kind === "key" ? "is-key" : attr.kind === "derived" ? "is-derived" : "";
  return (
    <div
      className={`erd-node erd-ell ${kind} ${part ? "is-part" : ""} ${p.className ?? ""}`}
      style={at(p.x, p.y, p.s, p.style)}
      data-erd-attr={attr.name}
      title={attr.meaning || undefined}
    >
      {attr.name}
    </div>
  );
}

export function Text({ children, className, ...p }: NodeProps & { children: ReactNode }) {
  return (
    <div className={`erd-node ${className ?? ""}`} style={at(p.x, p.y, p.s, p.style)}>
      {children}
    </div>
  );
}
