import type { PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import type { PlanResult } from "./plan-actions";

/** How the plan should look right away, before the server answers (React useOptimistic) */
export type Patch = (p: PlanDetail) => PlanDetail;
/** Runs a plan action: the tapped button spins, the optional patch shows at once, errors show in the plan */
export type Run = (action: () => Promise<PlanResult>, after?: () => void, optimistic?: Patch) => void;

export const without = (list: Person[], id: string) => list.filter((p) => p.user_id !== id);

/** Me, as a person in this plan */
export const meIn = (p: PlanDetail): Person | undefined =>
  [p.host, ...p.confirmed, ...p.invited].find((x) => x.user_id === p.me);

/** When I last finished a change to a plan, so its live echo can be told apart from others' changes */
export const lastOwnAction = { at: 0 };
