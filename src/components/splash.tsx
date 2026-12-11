"use client";

import { useEffect, useState } from "react";

/** Set before the first paint (SPLASH_SCRIPT in src/app/layout.tsx): the splash already played in this tab's session */
const seen = () => document.documentElement.dataset.splash === "seen";

const DOTS = [
  { color: "#F7457A", x: "-50vw", y: "-50vh" },
  { color: "#FF8A1F", x: "50vw", y: "-50vh" },
  { color: "#2F6BFF", x: "-50vw", y: "50vh" },
  { color: "#12B886", x: "50vw", y: "50vh" },
];

/**
 * The opening splash (DECISIONS "Splash"), about 1.5 seconds, once per session, skippable by tap.
 * Rendered on the server so the app never shows first; the animation itself is CSS (globals.css),
 * with a plain fade for prefers-reduced-motion.
 */
export function Splash() {
  const [state, setState] = useState<"on" | "skipping" | "gone">("on");

  useEffect(() => {
    // Already played this session: CSS hides it, and it's taken out right away
    const t = setTimeout(() => setState("gone"), seen() ? 0 : 1600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (state !== "skipping") return;
    const t = setTimeout(() => setState("gone"), 220);
    return () => clearTimeout(t);
  }, [state]);

  if (state === "gone") return null;
  return (
    <div
      aria-hidden="true"
      onClick={() => setState("skipping")}
      className={`sq-splash fixed inset-0 z-[100] flex cursor-pointer items-center justify-center overflow-hidden bg-[#1D2B53] ${
        state === "skipping" ? "sq-splash--skip" : ""
      }`}
    >
      {DOTS.map((d) => (
        <span
          key={d.color}
          className="sq-splash-dot absolute top-1/2 left-1/2 -mt-3 -ml-3 size-6 rounded-full"
          style={{ backgroundColor: d.color, "--from-x": d.x, "--from-y": d.y } as React.CSSProperties}
        />
      ))}
      <div className="flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/squadle-wordmark.svg" alt="" width={240} height={74} className="sq-splash-logo block h-auto w-[240px]" />
        <p className="sq-splash-tagline mt-3 whitespace-nowrap font-display leading-none text-white">
          <span className="text-[17px]">Shared </span>
          <span className="text-[22px]">schedule</span>
          <span className="text-[17px]"> with the </span>
          <span className="text-[22px]">squad.</span>
        </p>
      </div>
    </div>
  );
}
