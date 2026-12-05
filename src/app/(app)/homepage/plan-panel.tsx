"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import { PeoplePicker, type GroupOption } from "@/components/audience-picker";
import { InviteByPhone } from "@/components/invite-by-phone";
import { dayLabel, hhmm, todayIL } from "@/lib/calendar";
import { fullName } from "@/lib/format";
import type { PlanDetail, Suggestion } from "@/lib/plans";
import type { Person } from "@/lib/types";
import {
  answerInvite,
  answerRequest,
  applySuggestion,
  cancelPlan,
  inviteNewFriend,
  inviteToPlan,
  leavePlan,
  requestToJoin,
  type PlanResult,
} from "./plan-actions";
import { PlanForm } from "./plan-form";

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

const describe = (s: Suggestion) =>
  [s.date && dayLabel(s.date), s.time && hhmm(s.time), s.location].filter(Boolean).join(" · ");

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
        {plan.mySuggestion && <p className="sq-muted">You suggested: {describe(plan.mySuggestion)}</p>}
        <button type="button" className="font-semibold text-blue hover:underline" onClick={() => setMode("join")}>
          Change suggestion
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

/** DECISIONS: a join request can suggest a date, time or place; the host decides */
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
  const [date, setDate] = useState(plan.mySuggestion?.date ?? "");
  const [time, setTime] = useState(plan.mySuggestion?.time ? hhmm(plan.mySuggestion.time) : "");
  const [location, setLocation] = useState(plan.mySuggestion?.location ?? "");
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => requestToJoin(plan.plan_id, { date, time, location }), onDone);
      }}
    >
      <p className="font-bold">Ask {plan.host.first_name} to join</p>
      <p className="sq-muted">
        Want to suggest a date, time or place? <span className="whitespace-nowrap">It&apos;s optional.</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="sq-label">Date</span>
          <input type="date" min={todayIL()} value={date} onChange={(e) => setDate(e.target.value)} className="sq-field" />
        </label>
        <label className="block">
          <span className="sq-label">Time</span>
          <input type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} className="sq-field" />
        </label>
      </div>
      <label className="block">
        <span className="sq-label">Place</span>
        <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} className="sq-field" />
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
                {r.suggestion && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-lavender px-3 py-2">
                    <span className="min-w-0 flex-1">Suggests: {describe(r.suggestion)}</span>
                    <button
                      type="button"
                      className="font-semibold text-blue hover:underline"
                      disabled={pending}
                      onClick={() => run(() => applySuggestion(plan.plan_id, r.suggestion!))}
                    >
                      Use it
                    </button>
                  </div>
                )}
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
