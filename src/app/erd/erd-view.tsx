"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSyncExternalStore } from "react";

// The 3D code (three.js) is its own chunk, fetched only here and only on a wide screen
const ErdApp = dynamic(() => import("./erd-app"), {
  ssr: false,
  loading: () => <p className="grid h-dvh place-items-center bg-sky text-[17px] font-semibold text-navy">Loading the ERD…</p>,
});

const WIDE = "(min-width: 1024px)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Desktop only: narrower screens get a message instead of the diagram */
export function ErdView() {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => null);
  if (wide === null) return <div className="h-dvh bg-sky" />;
  if (wide) return <ErdApp />;
  return (
    <main className="grid min-h-dvh place-items-center bg-sky px-6 text-center text-navy">
      <div className="sq-card max-w-sm space-y-3">
        <h1 className="font-display text-[28px] leading-tight">Squadle ERD</h1>
        <p className="text-[17px] font-semibold">Open Squadle on a computer to explore the ERD</p>
        <p className="sq-muted">The 3D diagram of our database needs a wider screen.</p>
        <Link href="/" className="sq-btn sq-btn--primary">
          Back to Squadle
        </Link>
      </div>
    </main>
  );
}
