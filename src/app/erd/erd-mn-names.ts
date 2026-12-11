// The M:N relationship each detail entity replaces, read left to right with a verb (a relationship's name is a verb).
// Copied from docs/ERD.md section 2; `npm run erd:check` makes sure the two agree.

export const MN_NAMES: Record<string, { left: string; verb: string; right: string }> = {
  FRIENDSHIP: { left: "USER", verb: "befriends", right: "USER" },
  MEMBERSHIP: { left: "FRIEND_GROUP", verb: "contains", right: "USER" },
  PARTICIPATION: { left: "USER", verb: "takes part in", right: "PLAN" },
  VOTE: { left: "USER", verb: "votes for", right: "LOCATION_SUGGESTION" },
  SLOT_FRIEND_SHARE: { left: "FREE_SLOT", verb: "is shown to", right: "USER" },
  SLOT_SQUAD_SHARE: { left: "FREE_SLOT", verb: "is shown to", right: "FRIEND_GROUP" },
  PLAN_FRIEND_SHARE: { left: "PLAN", verb: "is shown to", right: "USER" },
  PLAN_SQUAD_SHARE: { left: "PLAN", verb: "is shown to", right: "FRIEND_GROUP" },
  LINK_PLAN_INVITE: { left: "INVITATION", verb: "invites to", right: "PLAN" },
  PENDING_PLAN_INVITE: { left: "FRIENDSHIP", verb: "holds back", right: "PLAN" },
};
