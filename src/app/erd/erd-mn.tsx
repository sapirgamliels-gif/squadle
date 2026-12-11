// "▶ Play" on a detail entity: the original M:N first, then its diamond splits into the detail entity
// with two 1:M relationships and the combined key.

import { keysOf, manyToMany } from "./erd-graph";
import { Diamond, Ellipse, Entity, entityWidth, Pill, pillWidth, Text } from "./erd-shapes";

const X = { x: -440, y: -150 };
const Y = { x: 440, y: -150 };
const DT = { x: 0, y: 150 };
const D1 = { x: -220, y: 0 };
const D2 = { x: 220, y: 0 };
const ENT_H = 42; // half an entity's height

export function ManyToMany({ detail, step, onReplay, onClose }: { detail: string; step: number; onReplay: () => void; onClose: () => void }) {
  const mn = manyToMany(detail);
  if (!mn) return null;
  const { left, right } = mn;
  const split = step >= 1;
  const keys = keysOf(detail);
  const wx = entityWidth(left.entity);
  const wy = entityWidth(right.entity);
  const pw = (c: string) => pillWidth(c);
  // where a line from an entity's center leaves its box toward (tx, ty)
  const exit = (c: { x: number; y: number }, w: number, tx: number, ty: number) => {
    const dx = tx - c.x;
    const dy = ty - c.y;
    const t = Math.min(Math.abs(w / 2 / (dx || 1e-6)), Math.abs(ENT_H / (dy || 1e-6)));
    return { x: c.x + dx * t, y: c.y + dy * t };
  };
  const wd = entityWidth(detail);
  const ex = exit(X, wx, D1.x, D1.y);
  const ey = exit(Y, wy, D2.x, D2.y);
  const edl = exit(DT, wd, D1.x, D1.y);
  const edr = exit(DT, wd, D2.x, D2.y);
  const label = detail.toLowerCase().replaceAll("_", " ");
  const fade = (on: boolean) => (on ? "" : "erd-hidden");
  return (
    <div className="erd-mn" data-erd-mn={detail} data-erd-step={step}>
      <svg className="erd-links" viewBox="-640 -380 1280 760" width="1280" height="760">
        <g style={{ transition: "opacity 500ms ease", opacity: split ? 0 : 1 }}>
          <line x1={X.x} y1={X.y} x2={Y.x} y2={Y.y} stroke="#1D2B53" strokeOpacity=".35" strokeWidth="2" />
        </g>
        <g style={{ transition: "opacity 600ms ease 250ms", opacity: split ? 1 : 0 }}>
          <polyline points={`${X.x},${X.y} ${D1.x},${D1.y} ${DT.x},${DT.y}`} fill="none" stroke="#1D2B53" strokeOpacity=".35" strokeWidth="2" />
          <polyline points={`${Y.x},${Y.y} ${D2.x},${D2.y} ${DT.x},${DT.y}`} fill="none" stroke="#1D2B53" strokeOpacity=".35" strokeWidth="2" />
        </g>
        <g style={{ transition: "opacity 500ms ease", opacity: step >= 2 ? 1 : 0 }}>
          {keys.map((k, i) => (
            <line key={k.name} x1={DT.x} y1={DT.y} x2={(i - (keys.length - 1) / 2) * 220} y2={275} stroke="#12B886" strokeWidth="2.2" strokeOpacity=".75" />
          ))}
        </g>
      </svg>

      <Text x={0} y={-320} className="erd-caption">
        <span dir="rtl" lang="he">
          פירוק קשר רבים לרבים לשני קשרים של יחיד לרבים
        </span>
      </Text>
      <Text x={0} y={-272} className="erd-hint">
        {split ? `After: ${detail} with two one-to-many relationships` : `Before: ${left.entity} and ${right.entity}, many to many`}
      </Text>

      <Entity id={left.entity} x={X.x} y={X.y} />
      <Entity id={right.entity} x={Y.x} y={Y.y} />

      {/* before: one M:N diamond, the (min,max) of the M:N */}
      <Diamond verb={label} x={0} y={X.y} s={split ? 0.2 : 1} className={fade(!split)} />
      <Pill card={left.card} x={X.x + wx / 2 + 10 + pw(left.card) / 2} y={X.y - 36} className={fade(!split)} />
      <Pill card={right.card} x={Y.x - wy / 2 - 10 - pw(right.card) / 2} y={Y.y - 36} className={fade(!split)} />

      {/* after: the diamond splits into the detail entity and two 1:M relationships */}
      <Diamond verb={left.via.rel.verb} x={split ? D1.x : 0} y={split ? D1.y : X.y} s={split ? 1 : 0.3} className={fade(split)} />
      <Diamond verb={right.via.rel.verb} x={split ? D2.x : 0} y={split ? D2.y : X.y} s={split ? 1 : 0.3} className={fade(split)} />
      <Entity id={detail} x={DT.x} y={split ? DT.y : X.y} s={split ? 1 : 0.2} className={fade(split)} />
      <Pill card={left.via.other.card} x={ex.x + pw(left.via.other.card) / 2 + 14} y={ex.y + 6} className={fade(split)} />
      <Pill card={right.via.other.card} x={ey.x - pw(right.via.other.card) / 2 - 14} y={ey.y + 6} className={fade(split)} />
      <Pill card={left.via.me.card} x={edl.x - pw(left.via.me.card) / 2 - 16} y={edl.y - 8} className={fade(split)} />
      <Pill card={right.via.me.card} x={edr.x + pw(right.via.me.card) / 2 + 16} y={edr.y - 8} className={fade(split)} />

      {/* the combined key */}
      {keys.map((k, i) => (
        <Ellipse key={k.name} attr={k} x={(i - (keys.length - 1) / 2) * 220} y={275} className={fade(step >= 2)} />
      ))}

      <Text x={0} y={345} className={step >= 2 ? "" : "erd-hidden"}>
        <div className="flex gap-3">
          <button type="button" className="erd-btn" onClick={onReplay}>
            ↺ Replay
          </button>
          <button type="button" className="erd-btn" onClick={onClose} data-erd-close>
            Close
          </button>
        </div>
      </Text>
    </div>
  );
}
