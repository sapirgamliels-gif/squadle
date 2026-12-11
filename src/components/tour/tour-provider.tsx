"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { completeTour, seeTourOffer } from "@/app/(app)/tour-actions";
import { todayIL } from "@/lib/calendar";
import { buildDemo, type DemoData } from "@/lib/demo-data";
import type { LinkInvite } from "@/lib/link-invite";
import type { Person } from "@/lib/types";
import { CoachMarks } from "./coach-marks";
import { MAIN_TOUR, PLAN_TOUR } from "./steps";

type Kind = "main" | "plan";

type TourContext = {
  /** The demo squad while the main tour runs, else null: components show it instead of real data */
  demo: DemoData | null;
  /** The demo plan's sheet is open (the tour opens and closes it) */
  demoPlanOpen: boolean;
  /** The header menu is open (the tour's menu step shows what's in it) */
  demoMenuOpen: boolean;
  /** Start the main tour from the beginning (Replay tour, Take the tour) */
  startMain: () => void;
  /** Signed up through a plan link (null: no, or nothing left to show) */
  linkInvite: LinkInvite | null;
  /** The "Take the tour" card (people who had the plan tour, not the main one): show it now */
  offerMainTour: boolean;
  /** The card is on screen: counts this visit as one of its two */
  offerShown: () => void;
  /** Take the tour: starts the main tour, and the card never comes back */
  takeOffer: () => void;
  /** Not now: hides the card for this visit (the next visit may show it once more) */
  dismissOffer: () => void;
};

const Ctx = createContext<TourContext>({
  demo: null,
  demoPlanOpen: false,
  demoMenuOpen: false,
  startMain: () => {},
  linkInvite: null,
  offerMainTour: false,
  offerShown: () => {},
  takeOffer: () => {},
  dismissOffer: () => {},
});

/** Opening the app again this long after the card last showed is a new visit (the card's second chance) */
const NEW_VISIT_MS = 30 * 60 * 1000;

/** The demo squad while the tour shows it, else null (display only: nothing in it is ever saved) */
export const useDemo = () => useContext(Ctx).demo;
export const useTour = () => useContext(Ctx);

/**
 * The first-time product tour (DECISIONS "Product tour").
 * - New users: the main tour on /homepage, then /profile, over a made-up demo squad.
 * - People who signed up through a plan link: a short tour of that real plan instead, no demo data;
 *   then a "Take the tour" card offers the main one: right after, and once more on their next visit.
 * Finished or skipped is saved on the person's own row (main_tour_completed_at / plan_tour_completed_at),
 * so it doesn't come back on another device. Replay tour (profile) runs the main tour again.
 */
export function TourProvider({
  me,
  mainCompletedAt,
  planCompletedAt,
  linkInvite,
  offerCount,
  offerSeenAt,
  children,
}: {
  me: Person;
  mainCompletedAt: string | null;
  planCompletedAt: string | null;
  linkInvite: LinkInvite | null;
  offerCount: number;
  offerSeenAt: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [tour, setTour] = useState<{ kind: Kind; index: number; dir: 1 | -1 } | null>(null);
  const [mainDone, setMainDone] = useState(mainCompletedAt !== null);
  const [planDone, setPlanDone] = useState(planCompletedAt !== null);
  // The "Take the tour" card, as saved when this visit began (the layout stays mounted for the
  // whole visit): never shown yet, or shown once on a visit that has ended
  const [offerOpen] = useState(
    () =>
      offerCount === 0 ||
      (offerCount === 1 && (offerSeenAt === null || Date.now() - Date.parse(offerSeenAt) > NEW_VISIT_MS)),
  );
  const [offerClosed, setOfferClosed] = useState(false);
  const offerCounted = useRef(false);
  const offerShown = useCallback(() => {
    if (offerCounted.current) return;
    offerCounted.current = true;
    void seeTourOffer(offerCount === 0 ? 1 : 2);
  }, [offerCount]);
  // Plans whose tour found nothing to show (e.g. not visible yet): don't try again this visit
  const triedPlans = useRef(new Set<string>());
  const shown = useRef(0);

  const steps = tour?.kind === "plan" ? PLAN_TOUR : MAIN_TOUR;
  const step = tour ? steps[tour.index] : null;
  const planParam = search.get("plan");

  const finish = useCallback((kind: Kind) => {
    setTour(null);
    if (kind === "main") setMainDone(true);
    else setPlanDone(true);
    void completeTour(kind);
  }, []);

  const startMain = useCallback(() => {
    shown.current = 0;
    setTour({ kind: "main", index: 0, dir: 1 });
  }, []);

  // Starting by itself: the main tour for a new user on the calendar; the plan tour when someone who
  // signed up through a plan link opens that plan. After a short pause, so the page shows first.
  useEffect(() => {
    if (tour || pathname !== "/homepage") return;
    let start: (() => void) | null = null;
    if (linkInvite && !planDone) {
      if (planParam && linkInvite.plans.some((p) => String(p.plan_id) === planParam) && !triedPlans.current.has(planParam)) {
        start = () => {
          triedPlans.current.add(planParam);
          shown.current = 0;
          setTour({ kind: "plan", index: 0, dir: 1 });
        };
      }
    } else if (!mainDone && !planDone && !planParam && !search.get("month")) start = startMain;
    if (!start) return;
    const timer = setTimeout(start, 400);
    return () => clearTimeout(timer);
  }, [tour, pathname, planParam, search, linkInvite, planDone, mainDone, startMain]);

  // The main tour moves between pages by itself (and closes any real plan that was open)
  useEffect(() => {
    if (tour?.kind !== "main" || !step?.path) return;
    const elsewhere = pathname !== step.path || (step.path === "/homepage" && (search.has("plan") || search.has("month")));
    if (elsewhere) router.push(step.path, { scroll: false });
  }, [tour?.kind, step?.path, pathname, search, router]);

  const demo = useMemo(() => (tour?.kind === "main" ? buildDemo(me, todayIL()) : null), [tour?.kind, me]);

  const go = (delta: 1 | -1) => {
    if (!tour) return;
    const next = tour.index + delta;
    if (next < 0) return;
    if (next >= steps.length) {
      // A plan tour that never found its plan's parts isn't done: it can run another time
      if (tour.kind === "plan" && shown.current === 0) return setTour(null);
      return finish(tour.kind);
    }
    setTour({ ...tour, index: next, dir: delta });
  };

  // Progress dots: the spotlight steps, not the opening and closing cards
  const spots = steps.filter((s) => !s.kind);
  const dotIndex = step && !step.kind ? spots.indexOf(step) : -1;

  const value: TourContext = {
    demo,
    demoPlanOpen: !!demo && !!step?.sheet,
    demoMenuOpen: !!demo && !!step?.menu,
    startMain,
    linkInvite: planDone ? null : linkInvite,
    offerMainTour: !tour && !mainDone && planDone && offerOpen && !offerClosed,
    offerShown,
    takeOffer: () => {
      setOfferClosed(true);
      offerCounted.current = true;
      void seeTourOffer(2);
      startMain();
    },
    dismissOffer: () => setOfferClosed(true),
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      {demo && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4px)] z-[80] flex justify-center">
          <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[13px] font-bold text-navy shadow-md">
            <span className="size-2 rounded-full bg-pink" aria-hidden="true" />
            Demo squad
          </span>
        </div>
      )}
      {tour && step && (
        <CoachMarks
          key={`${tour.kind}-${step.id}`}
          step={step}
          dots={dotIndex >= 0 ? { current: dotIndex, total: spots.length } : null}
          canGoBack={tour.index > 0 && !(tour.kind === "main" && tour.index === 1)}
          nextLabel={tour.index === steps.length - 1 ? "Done" : "Next"}
          onNext={() => {
            if (step.kind === "finish") {
              finish("main");
              router.push("/homepage", { scroll: false });
            } else go(1);
          }}
          onBack={() => go(-1)}
          onSkip={() => finish(tour.kind)}
          onMissing={() => go(tour.dir)}
          topInset={demo ? 48 : 12}
          onShown={() => {
            shown.current++;
          }}
        />
      )}
    </Ctx.Provider>
  );
}
