"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TourStep } from "./steps";

type Box = { top: number; left: number; width: number; height: number };

const PAD = 8; // space between the element and the edge of the spotlight
const GAP = 12; // between the spotlight and the card
const EDGE = 12; // the card keeps this far from the screen's edges
const FIND_FOR = 5000; // how long to wait for a step's element to appear (a sheet opening, a new page)

/**
 * The tour's coach marks (DECISIONS "Product tour"): the screen dims in navy and one element shows
 * through a rounded cut-out, with a card next to it. Taps anywhere but the card are blocked, so
 * nothing on the page can be changed while the tour runs. Escape skips the tour.
 */
export function CoachMarks({
  step,
  dots,
  canGoBack,
  onNext,
  onBack,
  onSkip,
  onMissing,
  onShown,
  nextLabel = "Next",
  topInset = EDGE,
}: {
  step: TourStep;
  /** Progress: which dot is current, out of how many (none on the opening and closing cards) */
  dots: { current: number; total: number } | null;
  canGoBack: boolean;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** The step's element never showed up: move on */
  onMissing: () => void;
  /** The step showed (its element was found, or it has none) */
  onShown: () => void;
  nextLabel?: string;
  /** Room kept free at the top of the screen (the "Demo squad" badge) */
  topInset?: number;
}) {
  const [hole, setHole] = useState<Box | null>(null);
  const placement = step.placement;
  // Only ever rendered in the browser, once a tour has started
  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [cardH, setCardH] = useState(200);
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const missing = useRef(onMissing);
  const shown = useRef(onShown);
  useEffect(() => {
    missing.current = onMissing;
    shown.current = onShown;
  }, [onMissing, onShown]);

  // Find the element, scroll it into view, and keep the spotlight on it while things move
  useEffect(() => {
    const viewport = () => setView({ w: window.innerWidth, h: window.innerHeight });
    if (!step.target) {
      shown.current();
      window.addEventListener("resize", viewport);
      return () => window.removeEventListener("resize", viewport);
    }
    const selector = step.target;
    let el: Element | null = null;
    let frame = 0;
    let stopped = false;
    const started = Date.now();

    const measure = () => {
      if (!el || !el.isConnected) return;
      // Every element with the target (e.g. the menu button and its open menu) shows through as one
      const boxes = [...document.querySelectorAll(selector)].map((x) => x.getBoundingClientRect()).filter((b) => b.width > 0);
      if (boxes.length === 0) return;
      const r = {
        top: Math.min(...boxes.map((b) => b.top)),
        left: Math.min(...boxes.map((b) => b.left)),
        bottom: Math.max(...boxes.map((b) => b.bottom)),
        right: Math.max(...boxes.map((b) => b.right)),
      };
      const width = r.right - r.left;
      const vh = window.innerHeight;
      // A tall element shows only its visible part
      const top = Math.max(r.top, EDGE);
      const bottom = Math.min(r.bottom, vh - EDGE);
      setHole({ top: top - PAD, left: r.left - PAD, width: width + PAD * 2, height: Math.max(bottom - top, 0) + PAD * 2 });
      viewport();
    };
    // Follow it for a moment while it scrolls into place
    const follow = (until: number) => {
      measure();
      if (!stopped && Date.now() < until) frame = requestAnimationFrame(() => follow(until));
    };
    const find = () => {
      if (stopped) return;
      el = document.querySelector(selector);
      if (!el) {
        if (Date.now() - started > FIND_FOR) return missing.current();
        frame = requestAnimationFrame(find);
        return;
      }
      shown.current();
      // To the top (under the header, see globals.css), so the card fits under it; a card that
      // goes above needs the element lower down
      el.scrollIntoView({ block: placement === "above" ? "center" : "start", behavior: "smooth" });
      follow(Date.now() + 900);
    };
    find();

    const onMove = () => measure();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [step.target, step.id, placement]);

  useLayoutEffect(() => {
    if (card.current) setCardH(card.current.offsetHeight);
  }, [step.id, hole, view.w]);

  // The main button takes focus on each step; Escape skips the tour
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
  }, [step.id]);
  const skip = useCallback(() => onSkip(), [onSkip]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        skip();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [skip]);

  // Where the card goes: under the element, else over it (or the other way round if the step asks).
  // An element too tall for both shows only its top part, with the card under it.
  const width = Math.min(340, view.w - EDGE * 2);
  let left = (view.w - width) / 2;
  let top = (view.h - cardH) / 2;
  let spotBox = hole;
  if (hole) {
    left = Math.min(Math.max(hole.left + hole.width / 2 - width / 2, EDGE), view.w - width - EDGE);
    const below = hole.top + hole.height + GAP;
    const above = hole.top - GAP - cardH;
    const fitsBelow = below + cardH <= view.h - EDGE;
    const fitsAbove = above >= topInset;
    if (step.placement === "above" && fitsAbove) top = above;
    else if (fitsBelow) top = below;
    else if (fitsAbove) top = above;
    else {
      const room = view.h - EDGE - cardH - GAP - hole.top;
      if (room >= 80) {
        spotBox = { ...hole, height: room };
        top = hole.top + room + GAP;
      } else top = view.h - cardH - EDGE;
    }
  }
  top = Math.max(topInset, Math.min(top, view.h - cardH - EDGE));

  // No element: the spotlight closes to a point in the middle, so the whole screen is dimmed
  const spot = spotBox ?? { top: view.h / 2, left: view.w / 2, width: 0, height: 0 };
  const isModal = step.kind === "welcome" || step.kind === "finish";

  return (
    <div className="fixed inset-0 z-[70]" style={{ touchAction: "none" }}>
      {/* Blocks every tap on the page */}
      <div className="absolute inset-0" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed rounded-[18px] motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-out"
        style={{ ...spot, boxShadow: hole ? "0 0 0 3px rgba(255, 255, 255, 0.9), 0 0 0 200vmax rgba(29, 43, 83, 0.7)" : "0 0 0 200vmax rgba(29, 43, 83, 0.7)" }}
      />
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
        className="fixed rounded-[22px] bg-white p-5 text-navy shadow-[0_12px_40px_rgba(29,43,83,0.35)] motion-safe:transition-[top,left] motion-safe:duration-300 motion-safe:ease-out"
        style={{ top, left, width }}
      >
        <div key={step.id} className="motion-safe:animate-[sq-tour-in_0.25s_ease-out]">
          <h2 id="tour-title" className={`font-display leading-tight ${isModal ? "text-[28px]" : "text-[22px]"}`}>
            {step.title}
          </h2>
          <p id="tour-text" className="mt-1.5 text-[16px] leading-snug">
            {step.text}
          </p>

          {step.kind === "welcome" ? (
            <div className="mt-5 flex gap-2">
              <button type="button" className="sq-btn sq-btn--secondary" onClick={onSkip}>
                Skip
              </button>
              <button ref={primary} type="button" className="sq-btn sq-btn--primary" onClick={onNext}>
                Start
              </button>
            </div>
          ) : step.kind === "finish" ? (
            <div className="mt-5">
              <button ref={primary} type="button" className="sq-btn sq-btn--primary" onClick={onNext}>
                Back to the calendar
              </button>
            </div>
          ) : (
            <>
              {dots && (
                <div className="mt-4 flex items-center gap-1.5" aria-label={`Step ${dots.current + 1} of ${dots.total}`} role="img">
                  {Array.from({ length: dots.total }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2 rounded-full motion-safe:transition-all ${i === dots.current ? "w-5 bg-blue" : "w-2 bg-navy/20"}`}
                    />
                  ))}
                </div>
              )}
              <div className="mt-4 flex items-center gap-2">
                <button type="button" onClick={onSkip} className="mr-auto py-2 pr-2 font-semibold text-muted hover:underline">
                  Skip tour
                </button>
                {canGoBack && (
                  <button type="button" className="sq-btn sq-btn--secondary !w-auto !px-5 !py-2.5" onClick={onBack}>
                    Back
                  </button>
                )}
                <button ref={primary} type="button" className="sq-btn sq-btn--primary !w-auto !px-6 !py-2.5" onClick={onNext}>
                  {nextLabel}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
