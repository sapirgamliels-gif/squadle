// The mini map (all 20 entities as dots; click one to jump there) and the faint network far behind the scene.

import { ENTITIES, RELATIONSHIPS } from "./erd-model";
import { FRIEND, MAP, MAP_BOUNDS } from "./erd-map";

const W = 210;
const H = 140;
const k = Math.min((W - 24) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX), (H - 24) / (MAP_BOUNDS.maxY - MAP_BOUNDS.minY));
const P = (id: string) => ({ x: 12 + (MAP[id].x - MAP_BOUNDS.minX) * k, y: 12 + (MAP[id].y - MAP_BOUNDS.minY) * k });

export function MiniMap({ current, onJump }: { current: string; onJump: (id: string) => void }) {
  return (
    <nav className="erd-panel erd-mini" aria-label="Mini map">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {RELATIONSHIPS.map((r) => {
          const a = P(r.a.entity);
          const b = P(r.b.entity);
          const hot = r.a.entity === current || r.b.entity === current;
          return (
            <line
              key={r.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#1D2B53"
              strokeOpacity={hot ? 0.55 : 0.12}
              strokeWidth={hot ? 1.6 : 1}
            />
          );
        })}
        {ENTITIES.map((e) => {
          const p = P(e.id);
          const now = e.id === current;
          return (
            <circle
              key={e.id}
              cx={p.x}
              cy={p.y}
              r={now ? 7 : 4.5}
              fill={now ? "#F7457A" : e.detail ? "#7B5CFF" : "#1D2B53"}
              onClick={() => onJump(e.id)}
              data-erd-dot={e.id}
              role="button"
              aria-label={e.id}
            >
              <title>{e.id}</title>
            </circle>
          );
        })}
      </svg>
    </nav>
  );
}

const NK = 26; // network scale
export function Network({ current }: { current: string }) {
  const c = MAP[current];
  return (
    <div className="erd-net" style={{ transform: `translate(${-c.x * NK * 0.35}px, ${-c.y * NK * 0.35}px)` }} aria-hidden="true">
      <svg width="2800" height="2000" viewBox="-1400 -1000 2800 2000">
        {RELATIONSHIPS.map((r) => (
          <line
            key={r.id}
            x1={MAP[r.a.entity].x * NK}
            y1={MAP[r.a.entity].y * NK}
            x2={MAP[r.b.entity].x * NK}
            y2={MAP[r.b.entity].y * NK}
            stroke={FRIEND[MAP[r.a.entity].tint]}
            strokeWidth="5"
          />
        ))}
        {ENTITIES.map((e) => (
          <rect
            key={e.id}
            x={MAP[e.id].x * NK - 70}
            y={MAP[e.id].y * NK - 24}
            width="140"
            height="48"
            rx="10"
            fill={FRIEND[MAP[e.id].tint]}
          />
        ))}
      </svg>
    </div>
  );
}
