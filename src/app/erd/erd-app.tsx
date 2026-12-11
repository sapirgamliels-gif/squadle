"use client";

// The 3D ERD (loaded only on /erd, only on desktop widths: see erd-view.tsx)
import type { CameraControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import { pos } from "./erd-geometry";
import { ErdLegend } from "./erd-legend";
import { RELATIONSHIPS } from "./erd-model";
import { ErdPanel } from "./erd-panel";
import { ErdScene, frame } from "./erd-scene";

export default function ErdApp() {
  const controls = useRef<CameraControls | null>(null);
  // selected: the open entity; shown: whose attributes are on screen (they fold back after it closes)
  const [selected, setSelected] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  const select = useCallback(
    (id: string) => {
      if (selected === id) return setSelected(null); // a second click closes it
      setSelected(id);
      setShown(id);
      const p = pos(id);
      // Shifted left, so the side panel doesn't cover the unfolded attributes
      void controls.current?.setFocalOffset(6, 0, 0, true);
      void controls.current?.setLookAt(p.x, 26, p.z + 22, p.x, 0, p.z, true);
    },
    [selected],
  );

  const reset = useCallback(() => {
    setSelected(null);
    void controls.current?.setFocalOffset(0, 0, 0, true);
    void frame(controls.current, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rel = RELATIONSHIPS.find((r) => r.id === hovered);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-sky font-sans text-navy">
      {/* The left column: title, controls and legend, so nothing covers the diagram */}
      <aside className="flex w-[300px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-white bg-white/60 p-5">
        <div>
          <h1 className="font-display text-[30px] leading-tight">Squadle ERD</h1>
          <p className="text-[14px] text-muted">Chen notation · 20 entities · 37 relationships</p>
        </div>
        <ul className="space-y-0.5 text-[13.5px]">
          <li>Drag to rotate · right-drag to pan · scroll to zoom</li>
          <li>Click an entity to see its attributes (click again or Esc to close)</li>
          <li>Point at a relationship to read its (min,max)</li>
        </ul>
        <button type="button" onClick={reset} className="sq-btn sq-btn--primary">
          Reset view
        </button>
        <ErdLegend />
      </aside>

      <div className="relative min-w-0 flex-1">
        <Canvas
          camera={{ position: [0, 80, 60], fov: 38, near: 0.5, far: 600 }}
          dpr={[1, 2]}
          aria-label="3D entity relationship diagram of the Squadle database"
        >
          <ErdScene
            selected={selected}
            shown={shown}
            hovered={hovered}
            onSelect={select}
            onHover={setHovered}
            onClosed={() => setShown((s) => (s === selected ? s : null))}
            controls={controls}
          />
        </Canvas>

        {rel && (
          <div role="status" className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-6">
            <p className="max-w-3xl rounded-[22px] bg-navy px-5 py-3 text-center text-[15px] font-semibold text-white shadow-lg">
              <span className="mr-2 font-display text-pink">{rel.verb}</span>
              {rel.readA}; {lower(rel.readB)}.
            </p>
          </div>
        )}

        {selected && <ErdPanel entity={selected} onClose={() => setSelected(null)} />}
      </div>
    </div>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
