"use client";

import { PersonRow } from "@/components/person-row";
import { useDemo, useTour } from "@/components/tour/tour-provider";
import { FriendGroups } from "./friend-groups";

/**
 * While the product tour runs, the profile shows the demo squad's friends and squads instead of mine
 * (display only, DECISIONS "Product tour"). Mine stay underneath and come back when it ends.
 */
export function DemoSwap({ show, children }: { show: "friends" | "squads"; children: React.ReactNode }) {
  const demo = useDemo();
  if (!demo) return <>{children}</>;
  if (show === "squads")
    return <FriendGroups groups={demo.groups} friends={demo.friends.map((person, i) => ({ friendship_id: -(i + 1), person }))} />;
  return (
    <div className="sq-card">
      <h3 className="sq-card-title">
        Your friends <span className="sq-muted">({demo.friends.length})</span>
      </h3>
      <ul>
        {demo.friends.map((p) => (
          <PersonRow key={p.user_id} person={p} />
        ))}
      </ul>
    </div>
  );
}

/** Profile: run the product tour again, on the demo squad */
export function ReplayTour() {
  const { startMain } = useTour();
  return (
    <button type="button" className="sq-btn sq-btn--secondary" onClick={startMain}>
      Replay tour
    </button>
  );
}
