"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import { PeoplePicker, type GroupOption } from "@/components/audience-picker";
import { InviteByPhone } from "@/components/invite-by-phone";
import { dayLabel, hhmm, todayIL } from "@/lib/calendar";
import { fullName } from "@/lib/format";
import type { PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import {
  answerInvite,
  answerRequest,
  cancelPlan,
  inviteNewFriend,
  inviteToPlan,
  leavePlan,
  requestToJoin,
  type PlanResult,
} from "./plan-actions";
import { FindATime } from "./find-a-time";
import { PlaceSection } from "./place-section";
import { PlanForm } from "./plan-form";
import { PlanLive } from "./plan-live";

type Mode = "view" | "edit" | "invite" | "join";

/** A plan, opened over the calendar with its own link (/homepage?plan=ID) */
export function PlanPanel({
  plan,
  friends,
  groups,
  onClose,
}: {
  plan: PlanDetail;
  friends: Person[];
  groups: GroupOption[];
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("view");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cancelled = plan.status === "cancelled";

  const run = (action: () => Promise<PlanResult>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await action();
      if (!res.ok) return setError(res.error);
      after?.();
    });

  const title = (
    <span className={cancelled ? "text-muted line-through" : ""}>
      {plan.title}
    </span>
  );

  if (mode === "edit")
    return (
      <Overlay title="Edit plan" onClose={onClose}>
        <PlanForm plan={plan} friends={friends} groups={groups} onSaved={() => setMode("view")} onCancel={() => setMode("view")} />
      </Overlay>
    );

  return (
    <Overlay title={title} onClose={onClose}>
      {!cancelled && <PlanLive planId={plan.plan_id} />}
      <div className={`space-y-5 ${cancelled ? "opacity-70" : ""}`}>
        {cancelled && (
          <p className="rounded-2xl bg-white px-4 py-3 font-semibold text-muted">This plan was cancelled.</p>
        )}

        {/* Details */}
        <div className="sq-card space-y-1.5 !py-4">
          <Detail icon="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z">{plan.plan_date ? dayLabel(plan.plan_date) : <Open>Date to be decided</Open>}</Detail>
          <Detail icon="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z">{plan.start_time ? hhmm(plan.start_time) : <Open>Time to be decided</Open>}</Detail>
          <Detail icon="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z">{plan.location ?? <Open>Place to be decided</Open>}</Detail>
          <p className="sq-muted pt-1">{plan.isHost ? "You're hosting" : `Hosted by ${fullName(plan.host)}`}</p>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
            {error}
          </p>
        )}

        {/* What I can do */}
        {!cancelled && (
          <MyActions plan={plan} mode={mode} setMode={setMode} pending={pending} run={run} friends={friends} groups={groups} />
        )}

        {/* Working out the details together (DECISIONS): when, and where */}
        {!cancelled && plan.isMember && !plan.plan_date && (
          <FindATime plan={plan} me={plan.me} pending={pending} run={run} onSetDirectly={() => setMode("edit")} />
        )}
        {!cancelled && plan.isMember && !plan.location && (
          <PlaceSection plan={plan} me={plan.me} pending={pending} run={run} onSetDirectly={() => setMode("edit")} />
        )}

        {/* Who's going */}
        <section>
          <h3 className="sq-card-title mb-2">Going ({plan.confirmed.length})</h3>
          <ul className="sq-card !py-1">
            {plan.confirmed.map((p) => (
              <li key={p.user_id} className="flex items-center gap-3 py-2">
                <Avatar user={p} size={36} />
                <span className="min-w-0 flex-1 truncate font-semibold">{fullName(p)}</span>
                {p.user_id === plan.host.user_id && <span className="sq-tag sq-tag--soft">Host</span>}
              </li>
            ))}
          </ul>
        </section>

        {/* The album: confirmed participants, from the plan's date (DECISIONS) */}
        {plan.myStatus === "confirmed" && !cancelled && <AlbumEntry date={plan.plan_date} planId={plan.plan_id} />}

        {/* Everyone in the plan sees who's invited (DECISIONS); the host sees it below with requests */}
        {!plan.isHost && plan.isMember && plan.invited.length > 0 && (
          <section>
            <h3 className="sq-card-title mb-2">Invited ({plan.invited.length})</h3>
            <ul className="sq-card !py-1">
              {plan.invited.map((p) => (
                <li key={p.user_id} className="flex items-center gap-3 py-2">
                  <Avatar user={p} size={32} />
                  <span className="truncate font-semibold">{p.user_id === plan.me ? "You" : fullName(p)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Host only: invites waiting and join requests */}
        {plan.isHost && !cancelled && <HostPending plan={plan} pending={pending} run={run} />}

        {!cancelled && <ShareLink planId={plan.plan_id} />}
      </div>
    </Overlay>
  );
}

function Detail({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 font-semibold">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-muted">
        <path d={icon} />
      </svg>
      {children}
    </p>
  );
}
function AlbumEntry({ planId, date }: { planId: number; date: string | null }) {
  const opened = date !== null && date <= todayIL();
  return (
    <section className="sq-card sq-card--soft flex items-center gap-3 !py-3.5">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-violet">
        <path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
      </svg>
      {opened ? (
        <>
          <span className="min-w-0 flex-1 font-semibold">Photos and notes from this plan</span>
          <Link href={`/album/${planId}`} className="sq-btn sq-btn--primary !w-auto !px-5 !py-2.5 !text-[15px]">
            Album
          </Link>
        </>
      ) : (
        <span className="text-muted">
          {date ? `The album opens on ${dayLabel(date)}.` : "The album opens once the plan has a date."}
        </span>
      )}
    </section>
  );
}

const Open = ({ children }: { children: React.ReactNode }) => <span className="font-normal text-muted">{children}</span>;

function MyActions({
  plan,
  mode,
  setMode,
  pending,
  run,
  friends,
  groups,
}: {
  plan: PlanDetail;
  mode: Mode;
  setMode: (m: Mode) => void;
  pending: boolean;
  run: (a: () => Promise<PlanResult>, after?: () => void) => void;
  friends: Person[];
  groups: GroupOption[];
}) {
  const [confirming, setConfirming] = useState(false);

  if (plan.isHost) {
    if (mode === "invite")
      return <InviteMore plan={plan} friends={friends} groups={groups} pending={pending} run={run} onDone={() => setMode("view")} />;
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="sq-btn sq-btn--primary" onClick={() => setMode("invite")}>
            Invite friends
          </button>
          <button type="button" className="sq-btn sq-btn--secondary" onClick={() => setMode("edit")}>
            Edit plan
          </button>
        </div>
        {confirming ? (
          <div className="flex items-center justify-center gap-3">
            <span className="font-semibold">Cancel for everyone?</span>
            <button type="button" className="sq-btn sq-btn--sm sq-btn--ghost" disabled={pending} onClick={() => run(() => cancelPlan(plan.plan_id))}>
              Yes, cancel plan
            </button>
            <button type="button" className="sq-muted hover:underline" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button type="button" className="sq-muted w-full py-1 font-semibold hover:underline" onClick={() => setConfirming(true)}>
            Cancel plan
          </button>
        )}
      </div>
    );
  }

  if (plan.myStatus === "invited")
    return (
      <div className="space-y-2">
        <p className="font-semibold">{plan.host.first_name} invited you.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="sq-btn sq-btn--confirm" disabled={pending} onClick={() => run(() => answerInvite(plan.plan_id, true))}>
            I&apos;m in
          </button>
          <button type="button" className="sq-btn sq-btn--ghost" disabled={pending} onClick={() => run(() => answerInvite(plan.plan_id, false))}>
            Can&apos;t make it
          </button>
        </div>
      </div>
    );

  if (plan.myStatus === "confirmed")
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#D7F5EA] px-4 py-3">
        <span className="font-bold">You&apos;re going</span>
        {confirming ? (
          <span className="flex items-center gap-3">
            <button type="button" className="sq-btn sq-btn--sm sq-btn--ghost" disabled={pending} onClick={() => run(() => leavePlan(plan.plan_id))}>
              Yes, leave
            </button>
            <button type="button" className="sq-muted hover:underline" onClick={() => setConfirming(false)}>
              Stay
            </button>
          </span>
        ) : (
          <button type="button" className="sq-muted font-semibold hover:underline" onClick={() => setConfirming(true)}>
            Leave plan
          </button>
        )}
      </div>
    );

  if (mode === "join") return <JoinForm plan={plan} pending={pending} run={run} onDone={() => setMode("view")} />;

  if (plan.myStatus === "requested")
    return (
      <div className="space-y-1 rounded-2xl bg-white px-4 py-3">
        <p className="font-bold">You asked to join. {plan.host.first_name} will answer.</p>
        {plan.myMessage && <p className="sq-muted">&ldquo;{plan.myMessage}&rdquo;</p>}
        <button type="button" className="font-semibold text-blue hover:underline" onClick={() => setMode("join")}>
          {plan.myMessage ? "Change message" : "Add a message"}
        </button>
      </div>
    );

  const before = { declined: "You said you can't make it.", rejected: "Your request wasn't accepted.", left: "You left this plan." } as const;
  return (
    <div className="space-y-2">
      {plan.myStatus && plan.myStatus in before && (
        <p className="sq-muted">{before[plan.myStatus as keyof typeof before]}</p>
      )}
      <button type="button" className="sq-btn sq-btn--primary" onClick={() => setMode("join")}>
        Ask to join
      </button>
    </div>
  );
}

/** DECISIONS: a join request can carry an optional short message; the host decides */
function JoinForm({
  plan,
  pending,
  run,
  onDone,
}: {
  plan: PlanDetail;
  pending: boolean;
  run: (a: () => Promise<PlanResult>, after?: () => void) => void;
  onDone: () => void;
}) {
  const [message, setMessage] = useState(plan.myMessage ?? "");
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => requestToJoin(plan.plan_id, message), onDone);
      }}
    >
      <p className="font-bold">Ask {plan.host.first_name} to join</p>
      <label className="block">
        <span className="sq-label">
          Message <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={200}
          rows={2}
          placeholder="Can I bring a friend?"
          className="sq-field resize-none"
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="sq-btn sq-btn--primary" disabled={pending}>
          {pending ? "Sending…" : "Send request"}
        </button>
        <button type="button" className="sq-btn sq-btn--ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function InviteMore({
  plan,
  friends,
  groups,
  pending,
  run,
  onDone,
}: {
  plan: PlanDetail;
  friends: Person[];
  groups: GroupOption[];
  pending: boolean;
  run: (a: () => Promise<PlanResult>, after?: () => void) => void;
  onDone: () => void;
}) {
  const involved = new Set(
    [...plan.confirmed, ...plan.pending.map((p) => p.person), ...plan.awaitingFriends].map((p) => p.user_id),
  );
  const available = friends.filter((f) => !involved.has(f.user_id));
  const [groupIds, setGroupIds] = useState<number[]>([]);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  return (
    <div className="space-y-3">
      <p className="font-bold">Invite friends</p>
      <p className="sq-muted">Inviting a group invites the people in it right now.</p>
      <PeoplePicker
        groups={groups}
        friends={available}
        groupIds={groupIds}
        friendIds={friendIds}
        onChange={(g, f) => {
          setGroupIds(g);
          setFriendIds(f);
        }}
      />
      <InviteByPhone
        planId={plan.plan_id}
        busy={pending}
        pickedIds={[...involved, ...friendIds]}
        onPick={(person, kind) =>
          kind === "friend"
            ? setFriendIds((ids) => [...ids, person.user_id])
            : // Not friends yet: the friend request (with the invite waiting on it) goes out now
              run(() => inviteNewFriend(plan.plan_id, person.user_id))
        }
      />
      <div className="flex gap-2">
        <button
          type="button"
          className="sq-btn sq-btn--primary"
          disabled={pending || groupIds.length + friendIds.length === 0}
          onClick={() => run(() => inviteToPlan(plan.plan_id, groupIds, friendIds), onDone)}
        >
          {pending ? "Sending…" : "Send invites"}
        </button>
        <button type="button" className="sq-btn sq-btn--ghost" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function HostPending({
  plan,
  pending,
  run,
}: {
  plan: PlanDetail;
  pending: boolean;
  run: (a: () => Promise<PlanResult>, after?: () => void) => void;
}) {
  const requests = plan.pending.filter((p) => p.status === "requested");
  const invited = plan.pending.filter((p) => p.status === "invited");
  const waiting = plan.awaitingFriends;
  if (requests.length + invited.length + waiting.length === 0) return null;
  return (
    <>
      {requests.length > 0 && (
        <section>
          <h3 className="sq-card-title mb-2">Asking to join ({requests.length})</h3>
          <ul className="space-y-2">
            {requests.map((r) => (
              <li key={r.participation_id} className="sq-card space-y-2 !py-3">
                <div className="flex items-center gap-3">
                  <Avatar user={r.person} size={36} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{fullName(r.person)}</span>
                </div>
                {r.message && <p className="rounded-xl bg-lavender px-3 py-2">&ldquo;{r.message}&rdquo;</p>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="sq-btn sq-btn--sm sq-btn--confirm"
                    disabled={pending}
                    onClick={() => run(() => answerRequest(r.participation_id, true))}
                    aria-label={`Accept ${fullName(r.person)}`}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="sq-btn sq-btn--sm sq-btn--ghost"
                    disabled={pending}
                    onClick={() => run(() => answerRequest(r.participation_id, false))}
                    aria-label={`Decline ${fullName(r.person)}`}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {invited.length > 0 && (
        <section>
          <h3 className="sq-card-title mb-2">Invited, no answer yet ({invited.length})</h3>
          <ul className="sq-card !py-1">
            {invited.map((r) => (
              <li key={r.participation_id} className="flex items-center gap-3 py-2">
                <Avatar user={r.person} size={32} />
                <span className="truncate font-semibold">{fullName(r.person)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {waiting.length > 0 && (
        <section>
          <h3 className="sq-card-title mb-2">Waiting on your friend request ({waiting.length})</h3>
          <ul className="sq-card !py-1">
            {waiting.map((p) => (
              <li key={p.user_id} className="flex items-center gap-3 py-2">
                <Avatar user={p} size={32} />
                <span className="truncate font-semibold">{fullName(p)}</span>
              </li>
            ))}
          </ul>
          <p className="sq-muted mt-1.5 px-1">They get the invite once they accept.</p>
        </section>
      )}
    </>
  );
}

/** DECISIONS: a plan has its own link, so it can be shared */
function ShareLink({ planId }: { planId: number }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="sq-muted w-full py-1 font-semibold hover:underline"
      onClick={async () => {
        await navigator.clipboard?.writeText(`${window.location.origin}/homepage?plan=${planId}`).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Link copied" : "Copy link to this plan"}
    </button>
  );
}
