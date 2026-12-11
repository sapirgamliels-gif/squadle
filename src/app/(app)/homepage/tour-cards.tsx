"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useTour } from "@/components/tour/tour-provider";
import { respondToRequest } from "@/app/(app)/profile/friend-actions";

/**
 * DECISIONS "Product tour", on the calendar:
 * - Signed up through a plan link: the plan they were invited to. Their inviter's friend request
 *   comes first (the invite waits on it), so accepting it here opens the plan, and its short tour.
 * - Had that plan tour: a small card offers the main tour, right after it and once more on the next
 *   visit (then only Replay tour on the profile).
 */
export function TourCards() {
  const { demo, linkInvite, offerMainTour } = useTour();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (demo) return null;

  if (linkInvite) {
    const plan = linkInvite.plans[0];
    const who = linkInvite.inviter.first_name;
    const accepted = linkInvite.friendship.status === "accepted";
    const href = `/homepage?plan=${plan.plan_id}`;
    return (
      <section className="sq-card mb-4 space-y-3" aria-labelledby="link-invite">
        <div>
          <h2 id="link-invite" className="sq-card-title">
            {who} invited you to &quot;{plan.title}&quot;
          </h2>
          <p className="sq-muted">
            {accepted ? "Open the plan to see who's in and help pick the time and place." : `Accept ${who}'s friend request to join the plan.`}
          </p>
        </div>
        {accepted ? (
          <Link href={href} scroll={false} className="sq-btn sq-btn--primary">
            Open the plan
          </Link>
        ) : (
          <button
            type="button"
            className="sq-btn sq-btn--primary"
            disabled={pending}
            aria-busy={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const res = await respondToRequest(linkInvite.friendship.friendship_id, true);
                if (!res.ok) return setError(res.error);
                router.push(href, { scroll: false });
              })
            }
          >
            Accept and open the plan
          </button>
        )}
        {error && (
          <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
            {error}
          </p>
        )}
      </section>
    );
  }

  if (offerMainTour) return <TakeTourCard />;

  return null;
}

function TakeTourCard() {
  const { offerShown, takeOffer, dismissOffer } = useTour();
  // Counted when it's actually on screen: dismissed or ignored, it gets one more visit
  useEffect(offerShown, [offerShown]);
  return (
    <section className="sq-card mb-4 flex items-center gap-3" aria-labelledby="take-tour">
      <div className="min-w-0 flex-1">
        <h2 id="take-tour" className="sq-card-title">
          New to Squadle?
        </h2>
        <p className="sq-muted">See how it works in a minute.</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <button type="button" className="sq-btn sq-btn--sm sq-btn--primary" onClick={takeOffer}>
          Take the tour
        </button>
        <button type="button" className="sq-muted text-[14px] font-semibold hover:underline" onClick={dismissOffer}>
          Not now
        </button>
      </div>
    </section>
  );
}
