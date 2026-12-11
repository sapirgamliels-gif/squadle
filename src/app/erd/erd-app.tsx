"use client";

// The ERD page: two entities in focus (the current one on the left, one related entity on the right),
// a deck of its other related entities behind, a mini map, and the whole network faint far behind.
// Click the right entity to move to it, the left one to unfold its attributes; ‹ › cycle its relationships.

import { useCallback, useEffect, useRef, useState } from "react";
import "./erd.css";
import { ENTITY, linksOf, manyToMany, startIndex } from "./erd-graph";
import { ErdLegend } from "./erd-legend";
import { MiniMap, Network } from "./erd-map-views";
import { ManyToMany } from "./erd-mn";
import { attrLayout, deckCard, deckOf, pairLayout, STAGE } from "./erd-place";
import { at, Diamond, Ellipse, Entity, Pill, Text } from "./erd-shapes";
import { FRIEND } from "./erd-map";

type Step = { id: string; idx: number };
type Mode = "pair" | "attrs" | "mn";
const DECK_TINTS = [FRIEND.pink, FRIEND.orange, FRIEND.blue, FRIEND.green];

/** The stage is drawn at 1280 × 760 and scaled to the window */
function useScale() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / (STAGE.w + 60), window.innerHeight / (STAGE.h + 80)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
}

/** The scene leans a few degrees and follows the mouse gently (±6°) */
function useTilt() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    let raf = 0;
    const move = (e: MouseEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const tick = () => {
      now.x += (target.x - now.x) * 0.06;
      now.y += (target.y - now.y) * 0.06;
      if (ref.current) ref.current.style.transform = `rotateX(${4 - now.y * 6}deg) rotateY(${now.x * 6}deg)`;
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("mousemove", move);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", move);
      cancelAnimationFrame(raf);
    };
  }, []);
  return ref;
}

/** Re-render once the page's font has loaded, so every shape is measured in it */
function useFontsReady() {
  const [, set] = useState(0);
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && set(1));
    return () => {
      live = false;
    };
  }, []);
}

export default function ErdApp() {
  useFontsReady();
  const scale = useScale();
  const tilt = useTilt();
  const [path, setPath] = useState<Step[]>([{ id: "USER", idx: 0 }]);
  const [mode, setMode] = useState<Mode>("pair");
  const [open, setOpen] = useState(false); // attributes unfolded (for the stagger in and out)
  const [mnStep, setMnStep] = useState(0);
  const [mnRun, setMnRun] = useState(0); // each Play (and Replay) runs the animation once
  const [ghost, setGhost] = useState<{ id: string; x: number; key: number } | null>(null);

  const { id: cur, idx } = path[path.length - 1];
  const links = linksOf(cur);
  const link = links[idx];
  const L = pairLayout(link);
  const deck = deckOf(cur, idx);

  const setIdx = useCallback(
    (f: (i: number, n: number) => number) =>
      setPath((p) => {
        const top = p[p.length - 1];
        const n = linksOf(top.id).length;
        return [...p.slice(0, -1), { ...top, idx: (f(top.idx, n) + n) % n }];
      }),
    [],
  );

  const go = (to: string) => {
    if (to === cur) return;
    // the old current entity fades out where it was, unless it comes back on the right
    setGhost({ id: cur, x: L.lx, key: path.length });
    setPath((p) => [...p, { id: to, idx: startIndex(to, cur) }]);
  };

  const back = useCallback((to?: number) => {
    setPath((p) => (p.length <= 1 ? p : p.slice(0, (to ?? p.length - 2) + 1)));
  }, []);

  const unfold = useCallback(() => {
    setMode("attrs");
    requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
  }, []);
  const fold = useCallback(() => {
    setOpen(false);
    setTimeout(() => setMode("pair"), 420);
  }, []);

  const play = useCallback(() => {
    setMnStep(0);
    setMnRun((n) => n + 1);
    setMode("mn");
  }, []);
  useEffect(() => {
    if (mode !== "mn") return;
    const t1 = setTimeout(() => setMnStep(1), 1700);
    const t2 = setTimeout(() => setMnStep(2), 2700);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [mode, mnRun]);

  useEffect(() => {
    if (!ghost) return;
    const t = setTimeout(() => setGhost(null), 450);
    return () => clearTimeout(t);
  }, [ghost]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (mode === "mn") setMode("pair");
        else if (mode === "attrs") fold();
        else back();
      } else if (mode === "pair" && e.key === "ArrowRight") setIdx((i) => i + 1);
      else if (mode === "pair" && e.key === "ArrowLeft") setIdx((i) => i - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [mode, fold, back, setIdx]);

  const pair = mode === "pair";
  const attrs = mode === "attrs";
  const hidePair = pair ? "" : "erd-hidden";
  const nodes = attrs ? attrLayout(ENTITY[cur].attrs) : [];
  const right = link.other.entity;
  const relAttrs = link.rel.attrs ?? [];
  const crumbs = path.length > 6 ? path.slice(-6) : path;
  const crumbBase = path.length - crumbs.length;

  return (
    <main className="erd">
      <Network current={cur} />

      <div className="erd-view">
        <div className="erd-stage" style={{ transform: `scale(${scale})` }}>
          <div className="erd-tilt" ref={tilt}>
            {/* ---- the pair: line, deck, two entities, diamond, (min,max) */}
            <div
              className={`erd-node erd-line ${hidePair}`}
              style={{ ...at(0, 0), left: `calc(50% + ${L.lx}px)`, width: L.rx - L.lx, transform: "translate(0, -50%)" }}
            />
            {deck.map((d, k) => {
              const c = deckCard(L.rx, L.wr, k + 1);
              return (
                <button
                  type="button"
                  key={`deck-${d.id}`}
                  className={`erd-node erd-ent erd-card ${hidePair}`}
                  style={at(c.x, c.y, c.s, {
                    width: c.w,
                    background: DECK_TINTS[k],
                    opacity: [0.4, 0.3, 0.2][k],
                    filter: `blur(${1.5 + k * 1.4}px)`,
                    zIndex: 3 - k,
                    overflow: "hidden",
                  })}
                  onClick={() => setIdx(() => d.idx)}
                  tabIndex={-1}
                  aria-hidden="true"
                  data-erd-deck={d.id}
                >
                  {d.id}
                </button>
              );
            })}

            {ghost && ghost.id !== right && ghost.id !== cur && (
              <Entity key={`ghost-${ghost.key}`} id={ghost.id} x={ghost.x} y={0} className="erd-out" style={{ zIndex: 5 }} />
            )}

            <Entity
              key={`e-${cur}`}
              id={cur}
              side="left"
              x={attrs ? 0 : L.lx}
              y={0}
              s={attrs ? 1.12 : 1}
              className={mode === "mn" ? "erd-hidden" : ""}
              style={{ zIndex: 20 }}
              onClick={attrs ? fold : unfold}
            />
            <Entity
              key={`e-${right}`}
              id={right}
              side="right"
              x={L.rx}
              y={0}
              className={`erd-in ${hidePair}`}
              style={{ zIndex: 10 }}
              onClick={() => go(right)}
            />
            <Diamond key={`d-${link.rel.id}`} verb={link.rel.verb} x={L.dx} y={0} className={`erd-in ${hidePair}`} style={{ zIndex: 12 }} />
            <Pill key={`pl-${link.rel.id}`} card={link.me.card} x={L.pillL} y={L.pillY} className={`erd-in ${hidePair}`} style={{ zIndex: 12 }} />
            <Pill key={`pr-${link.rel.id}`} card={link.other.card} x={L.pillR} y={L.pillY} className={`erd-in ${hidePair}`} style={{ zIndex: 12 }} />

            {/* a relationship's own attribute hangs from its diamond */}
            {relAttrs.length > 0 && (
              <>
                <svg className={`erd-links ${hidePair}`} viewBox="-640 -380 1280 760" width="1280" height="760" style={{ transition: "opacity 380ms" }}>
                  {relAttrs.map((a, i) => (
                    <line key={a.name} x1={L.dx} y1={0} x2={L.dx + i * 160} y2={L.dia.h / 2 + 62} stroke="#12B886" strokeWidth="2.2" strokeOpacity=".75" />
                  ))}
                </svg>
                {relAttrs.map((a, i) => (
                  <Ellipse key={`ra-${link.rel.id}-${a.name}`} attr={a} x={L.dx + i * 160} y={L.dia.h / 2 + 62} className={`erd-in ${hidePair}`} />
                ))}
              </>
            )}

            <Text x={0} y={relAttrs.length ? L.dia.h / 2 + 118 : 120} className={`erd-read ${hidePair}`}>
              {link.rel.readA.replace(/\.$/, "")}; {link.rel.readB.charAt(0).toLowerCase() + link.rel.readB.slice(1)}
            </Text>
            <Text x={L.lx} y={-80} className={`erd-hint ${hidePair}`}>
              Click to see its attributes
            </Text>
            {ENTITY[cur].detail && manyToMany(cur) && (
              <Text x={L.lx} y={92} className={hidePair}>
                <button type="button" className="erd-btn" onClick={play} data-erd-play>
                  ▶ Play M:N
                </button>
              </Text>
            )}

            <Text x={0} y={300} className={hidePair}>
              <div className="erd-nav">
                <button type="button" className="erd-btn" onClick={() => setIdx((i) => i - 1)} aria-label="Previous relationship" data-erd-nav="prev">
                  ‹
                </button>
                <span data-erd-count>
                  {idx + 1} / {links.length}
                </span>
                <button type="button" className="erd-btn" onClick={() => setIdx((i) => i + 1)} aria-label="Next relationship" data-erd-nav="next">
                  ›
                </button>
              </div>
            </Text>

            {/* ---- attributes, unfolding around the current entity */}
            {attrs && (
              <>
                <svg className="erd-links" viewBox="-640 -380 1280 760" width="1280" height="760">
                  {nodes.map((n) => (
                    <line
                      key={n.attr.name + n.i}
                      x1={n.px}
                      y1={n.py}
                      x2={n.x}
                      y2={n.y}
                      stroke="#12B886"
                      strokeWidth="2.2"
                      style={{ opacity: open ? 0.75 : 0, transition: `opacity 300ms ease ${open ? 120 + n.i * 35 : 0}ms` }}
                    />
                  ))}
                </svg>
                {nodes.map((n) => (
                  <Ellipse
                    key={n.attr.name + n.i}
                    attr={n.attr}
                    part={n.part}
                    x={open ? n.x : n.px * 0.4}
                    y={open ? n.y : n.py * 0.4}
                    s={open ? 1 : 0.4}
                    style={{ opacity: open ? 1 : 0, transitionDelay: `${open ? n.i * 35 : 0}ms`, zIndex: 15 }}
                  />
                ))}
                <Text x={0} y={355} className="erd-hint">
                  Click {cur} again or press Esc to fold
                </Text>
              </>
            )}

            {mode === "mn" && (
              <ManyToMany detail={cur} step={mnStep} onReplay={play} onClose={() => setMode("pair")} />
            )}
          </div>
        </div>
      </div>

      {/* ---- chrome */}
      <nav className="erd-crumbs" aria-label="Path">
        {crumbBase > 0 && <span>…</span>}
        {crumbs.map((s, i) => {
          const pos = crumbBase + i;
          const now = pos === path.length - 1;
          return (
            <span key={pos} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true">›</span>}
              <button type="button" className={now ? "is-now" : ""} onClick={() => !now && back(pos)} data-erd-crumb={s.id} aria-current={now ? "step" : undefined}>
                {s.id}
              </button>
            </span>
          );
        })}
      </nav>
      <header className="erd-brand">
        <h1>Squadle ERD</h1>
        <p>20 entities · 37 relationships</p>
      </header>
      <MiniMap current={cur} onJump={go} />
      <ErdLegend />
    </main>
  );
}
