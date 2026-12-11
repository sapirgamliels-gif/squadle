"use client";

import { CameraControls, Edges, Html, Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Box3, Vector3, type Group } from "three";
import type { Line2 } from "three-stdlib";
import { attributeLayout, BOX_H, bounds, cardinalityPos, DIAMOND, diamondPos, pos, type AttrNode, type P2 } from "./erd-geometry";
import { GROUPS, LAYOUT } from "./erd-layout";
import { ENTITIES, RELATIONSHIPS } from "./erd-model";
import type { ErdAttr } from "./erd-types";

const NAVY = "#1D2B53";
const HIGHLIGHT = "#F7457A";
const Y = BOX_H / 2;
/** Labels are page text that keeps facing the camera, and grows and shrinks with the zoom like the blocks do */
const SCALE = 52;

/** The default view: the whole diagram, seen from above at a slant, framed to fit the screen */
export async function frame(controls: CameraControls | null, smooth: boolean) {
  if (!controls) return;
  const b = bounds();
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  await controls.setLookAt(cx, 60, cz + 42, cx, 0, cz, smooth);
  await controls.fitToBox(new Box3(new Vector3(b.minX, 0, b.minZ), new Vector3(b.maxX, BOX_H, b.maxZ)), smooth, {
    paddingTop: 2,
    paddingBottom: 2,
    paddingLeft: 1,
    paddingRight: 1,
  });
}

const DIAMONDS = new Map(RELATIONSHIPS.map((r) => [r.id, diamondPos(r, RELATIONSHIPS)]));

type Props = {
  selected: string | null;
  shown: string | null;
  hovered: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onClosed: () => void;
  controls: React.RefObject<CameraControls | null>;
};

export function ErdScene({ selected, shown, hovered, onSelect, onHover, onClosed, controls }: Props) {
  const hoverRel = RELATIONSHIPS.find((r) => r.id === hovered) ?? null;
  const lit = new Set(hoverRel ? [hoverRel.a.entity, hoverRel.b.entity] : []);
  // While an entity is open, the rest steps back except its own relationships
  const near = (rel: { a: { entity: string }; b: { entity: string } }) =>
    !selected || rel.a.entity === selected || rel.b.entity === selected;
  useEffect(() => {
    void frame(controls.current, false);
  }, [controls]);

  return (
    <>
      <color attach="background" args={["#E6EEFF"]} />
      <ambientLight intensity={1.6} />
      <directionalLight position={[20, 40, 25]} intensity={1.4} />
      <CameraControls
        ref={controls}
        makeDefault
        minDistance={8}
        maxDistance={140}
        maxPolarAngle={Math.PI / 2.05}
        dollyToCursor
      />

      {RELATIONSHIPS.map((rel) => {
        const d = DIAMONDS.get(rel.id)!;
        const on = rel.id === hovered;
        const dim = !near(rel);
        const color = on ? HIGHLIGHT : NAVY;
        const opacity = dim ? 0.18 : 1;
        return (
          <group key={rel.id}>
            {[rel.a, rel.b].map((side) => {
              const e = pos(side.entity);
              const c = cardinalityPos(side.entity, d);
              return (
                <group key={side.entity + rel.id}>
                  <Line
                    points={[
                      [e.x, Y, e.z],
                      [d.x, Y, d.z],
                    ]}
                    color={color}
                    lineWidth={1.6}
                    transparent
                    opacity={opacity}
                  />
                  <Html position={[c.x, Y, c.z]} center distanceFactor={SCALE} wrapperClass="pointer-events-none" className="pointer-events-none" zIndexRange={[20, 0]}>
                    <span
                      className="block whitespace-nowrap rounded-full bg-sky/80 px-1 text-[17px] font-bold leading-tight"
                      style={{ color, opacity }}
                    >
                      {side.card}
                    </span>
                  </Html>
                </group>
              );
            })}
            <Diamond
              at={d}
              label={rel.verb}
              color={color}
              opacity={opacity}
              onOver={() => onHover(rel.id)}
              onOut={() => onHover(null)}
            />
            {/* A relationship's own attribute hangs off its diamond: shown with the relationship or either entity open */}
            {(on || selected === rel.a.entity || selected === rel.b.entity) &&
              rel.attrs?.map((attr, i) => {
              const at = { x: d.x + 2.6, z: d.z - 1.6 - i * 1.6 };
              return (
                <group key={attr.name}>
                  <Line points={[[d.x, Y, d.z], [at.x, Y, at.z]]} color={color} lineWidth={1.2} transparent opacity={opacity} />
                  <Html position={[at.x, Y, at.z]} center distanceFactor={SCALE} wrapperClass="pointer-events-none" className="pointer-events-none" zIndexRange={[20, 0]}>
                    <Ellipse attr={attr} small style={{ opacity }} />
                  </Html>
                </group>
              );
            })}
          </group>
        );
      })}

      {ENTITIES.map((e) => {
        const p = LAYOUT[e.id];
        const group = GROUPS[p.group].color;
        const dim = selected !== null && selected !== e.id;
        return (
          <group key={e.id} position={[p.x, Y, p.z]}>
            <mesh
              onClick={(ev) => {
                ev.stopPropagation();
                onSelect(e.id);
              }}
              onPointerOver={(ev) => {
                ev.stopPropagation();
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                document.body.style.cursor = "";
              }}
            >
              <boxGeometry args={[p.w, BOX_H, p.d]} />
              <meshStandardMaterial
                color={e.detail ? tint(group) : group}
                transparent
                opacity={dim ? 0.25 : 1}
              />
              <Edges color={lit.has(e.id) || selected === e.id ? HIGHLIGHT : NAVY} lineWidth={lit.has(e.id) ? 3 : 1.5} />
            </mesh>
            <Html position={[0, BOX_H / 2 + 0.01, 0]} center distanceFactor={SCALE} wrapperClass="pointer-events-none" className="pointer-events-none" zIndexRange={[30, 0]}>
              <span
                data-erd-entity={e.id}
                className={`block whitespace-nowrap rounded-md px-1 font-bold tracking-wide ${e.id === "USER" || e.id === "PLAN" ? "text-[30px]" : "text-[17px]"}`}
                style={{
                  color: e.detail ? NAVY : "#fff",
                  opacity: dim ? 0.3 : 1,
                  outline: lit.has(e.id) ? `2px solid ${HIGHLIGHT}` : undefined,
                }}
              >
                {lines(e.id).map((l) => (
                  <span key={l} className="block text-center leading-[1.05]">
                    {l}
                  </span>
                ))}
              </span>
            </Html>
          </group>
        );
      })}

      {shown && <Attributes key={shown} entity={shown} open={selected === shown} onClosed={onClosed} />}
    </>
  );
}

/** A relationship: a flat diamond (a 4-sided prism turned so its corners point along x and z) */
function Diamond({
  at,
  label,
  color,
  opacity,
  onOver,
  onOut,
}: {
  at: P2;
  label: string;
  color: string;
  opacity: number;
  onOver: () => void;
  onOut: () => void;
}) {
  return (
    <group position={[at.x, Y, at.z]}>
      <mesh
        scale={[DIAMOND.w / 2, 1, DIAMOND.d / 2]}
        onPointerOver={(ev) => {
          ev.stopPropagation();
          document.body.style.cursor = "pointer";
          onOver();
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
          onOut();
        }}
      >
        <cylinderGeometry args={[1, 1, 0.35, 4]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={opacity} />
        <Edges color={color} lineWidth={color === NAVY ? 1.5 : 2.5} />
      </mesh>
      <Html position={[0, 0.2, 0]} center distanceFactor={SCALE} wrapperClass="pointer-events-none" className="pointer-events-none" zIndexRange={[25, 0]}>
        <span
          data-erd-rel={label}
          className="block whitespace-nowrap rounded-full bg-white/70 px-1 text-[17px] font-semibold italic leading-none"
          style={{ color, opacity }}
        >
          {label}
        </span>
      </Html>
    </group>
  );
}

/** The attributes of an open entity, unfolding from its block (and folding back before they go) */
function Attributes({ entity, open, onClosed }: { entity: string; open: boolean; onClosed: () => void }) {
  const e = ENTITIES.find((x) => x.id === entity)!;
  const center = pos(entity);
  const nodes = useMemo(() => attributeLayout(entity, e.attrs), [entity, e.attrs]);
  const progress = useRef(0);
  const closed = useRef(false);
  useFrame((_, dt) => {
    const goal = open ? 1 : 0;
    progress.current += Math.sign(goal - progress.current) * Math.min(Math.abs(goal - progress.current), dt * 2.2);
    if (!open && progress.current <= 0 && !closed.current) {
      closed.current = true;
      onClosed();
    }
  });
  return (
    <>
      {nodes.map((n) => (
        <AttrView key={n.key} node={n} center={center} progress={progress} />
      ))}
    </>
  );
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

function AttrView({ node, center, progress }: { node: AttrNode; center: P2; progress: React.RefObject<number> }) {
  const group = useRef<Group>(null);
  const line = useRef<Line2>(null);
  const holder = useRef<HTMLDivElement>(null);
  useFrame(() => {
    // Parts start moving once their parent is mostly out
    const raw = Math.max(0, Math.min(1, progress.current * (1 + node.depth * 0.6) - node.depth * 0.6));
    const p = ease(raw);
    const from = { x: center.x + (node.from.x - center.x) * p, z: center.z + (node.from.z - center.z) * p };
    const at = { x: center.x + (node.at.x - center.x) * p, z: center.z + (node.at.z - center.z) * p };
    group.current?.position.set(at.x, Y + 0.05, at.z);
    line.current?.geometry.setPositions([from.x, Y, from.z, at.x, Y, at.z]);
    if (holder.current) holder.current.style.opacity = String(Math.min(1, raw * 1.5));
  });
  return (
    <>
      <Line ref={line} points={[[center.x, Y, center.z], [center.x, Y, center.z]]} color={NAVY} lineWidth={1.2} />
      <group ref={group} position={[center.x, Y, center.z]}>
        <Html center distanceFactor={SCALE} wrapperClass="pointer-events-none" className="pointer-events-none" zIndexRange={[40, 30]}>
          <div ref={holder} style={{ opacity: 0 }}>
            <Ellipse attr={node.attr} small={node.depth > 0} />
          </div>
        </Html>
      </group>
    </>
  );
}

/** An attribute in Chen notation: an ellipse; the key underlined; derived dashed; composite with its parts around it */
export function Ellipse({ attr, small, style }: { attr: ErdAttr; small?: boolean; style?: React.CSSProperties }) {
  return (
    <span
      data-erd-attr={attr.kind}
      className={`block whitespace-nowrap rounded-[50%] border-2 bg-white text-navy ${small ? "px-3.5 py-1 text-[15px]" : "px-5 py-2 text-[18px]"} ${attr.kind === "derived" ? "border-dashed" : "border-solid"} ${attr.kind === "key" ? "font-bold underline underline-offset-2" : "font-semibold"}`}
      style={{ borderColor: NAVY, ...style }}
    >
      {attr.name}
    </span>
  );
}

/** A long name on two lines, broken after an underscore so the lines are as even as possible */
function lines(name: string): string[] {
  if (name.length <= 11) return [name];
  let best = [name];
  let worst = Infinity;
  for (let i = name.indexOf("_"); i > 0; i = name.indexOf("_", i + 1)) {
    const parts = [name.slice(0, i + 1), name.slice(i + 1)];
    const w = Math.max(...parts.map((p) => p.length));
    if (w < worst) [best, worst] = [parts, w];
  }
  return best;
}

/** A lighter shade of a group color, for detail entities */
function tint(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * 0.62);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}
