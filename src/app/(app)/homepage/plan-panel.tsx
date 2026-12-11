"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import { PeoplePicker, type GroupOption } from "@/components/audience-picker";
import { InviteByPhone } from "@/components/invite-by-phone";
import { albumOpensLabel, dayLabel, hasStarted, hhmm } from "@/lib/calendar";
import { fullName, shortName } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { useBusy } from "@/lib/use-busy";
import type { PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import {
  answerInvite,
  answerRequest,
  cancelPlan,
  inviteNewFriend,
  inviteToPlan,
  leavePlan,
  loadPlan,
  requestToJoin,
} from "./plan-actions";
import { FindATime } from "./find-a-time";
import { PlaceSection } from "./place-section";
import { PlanForm } from "./plan-form";
import { PlanLive } from "./plan-live";
import { lastOwnAction, meIn, without, type Patch, type Run } from "./plan-run";

type Mode = "view" | "edit" | "invite" | "join";

export function PlanPanel({
  plan: fromServer,
  friends,
  groups,
  onClose,
}: {
  plan: PlanDetail;
  friends: Person[];
  groups: GroupOption[];
  onClose: () => void;
}) {
  // The product tour's demo plan (negative id): shown, never changed (DECISIONS "Product tour")
  const isDemo = fromServer.plan_id < 0;
  const [mode, setModeState] = useState<Mode>("view");
  const setMode = (m: Mode) => {
    if (!isDemo) setModeState(m);
  };
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A change that shows only in this plan comes back as the plan itself (no full page refresh);
  // it holds until the page sends a newer version.
  const [latest, setLatest] = useState<{ from: PlanDetail; plan: PlanDetail } | null>(null);
  const current = latest && latest.from === fromServer ? latest.plan : fromServer;
  // The plan as it will be once the action lands; back to the real version when it does (or fails)
  const [plan, applyOptimistic] = useOptimistic(current, (p: PlanDetail, patch: Patch) => patch(p));
  const busy = useBusy();
  const cancelled = plan.status === "cancelled";

  const run: Run = (action, after, optimistic) => {
    if (isDemo) return;
    const done = busy.begin();
    lastOwnAction.at = Date.now();
    start(async () => {
      setError(null);
      if (optimistic) applyOptimistic(optimistic);
      try {
        const res = await action();
        if (!res.ok) return setError(res.error);
        const next = res.plan;
        if (next) start(() => setLatest({ from: fromServer, plan: next }));
        after?.();
      } finally {
        lastOwnAction.at = Date.now();
        done();
      }
    });
  };

  // Someone else changed this plan: fetch just the plan. If it moved on the calendar (new date, time,
  // place or status), re-render the whole page instead.
  const router = useRouter();
  const reloadPlan = (checkCalendar: boolean) => {
    const from = fromServer;
    void loadPlan(from.plan_id).then((res) => {
      const next = res.ok ? res.plan : undefined;
      if (!next) return;
      const moved = (["plan_date", "start_time", "location", "status", "title"] as const).some((k) => next[k] !== from[k]);
      if (checkCalendar && moved) router.refresh();
      else start(() => setLatest({ from, plan: next }));
    });
  };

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
      {!cancelled && !isDemo && <PlanLive planId={plan.plan_id} me={plan.me} onPlanChanged={reloadPlan} />}
      <div
        className={`space-y-5 ${cancelled ? "opacity-70" : ""}`}
        onClickCapture={busy.capture}
        onSubmitCapture={busy.capture}
      >
        {cancelled && (
          <div className="rounded-2xl bg-white px-4 py-3">
            <p className="font-bold">This plan was cancelled</p>
            <p className="sq-muted">
              {plan.isHost ? "You called it off." : `${shortName(plan.host)} called it off.`} It stays here so you know.
            </p>
          </div>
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
        {plan.myStatus === "confirmed" && !cancelled && <AlbumEntry date={plan.plan_date} time={plan.start_time} planId={plan.plan_id} />}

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
function AlbumEntry({ planId, date, time }: { planId: number; date: string | null; time: string | null }) {
  // DECISIONS: the album opens when the plan starts (its date and time, or the start of the day)
  const opened = hasStarted(date, time);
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
          {date ? `The album opens when the plan starts: ${albumOpensLabel(date, time)}.` : "The album opens once the plan has a date."}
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
  run: Run;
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
          <button type="button" data-tour="invite-friends" className="sq-btn sq-btn--primary" onClick={() => setMode("invite")}>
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
        <p className="font-semibold">{shortName(plan.host)} invited you.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="sq-btn sq-btn--confirm" disabled={pending} onClick={() =>
              run(() => answerInvite(plan.plan_id, true), undefined, (p) => {
                const me = meIn(p);
                return {
                  ...p,
                  myStatus: "confirmed",
                  invited: without(p.invited, p.me),
                  confirmed: me ? [...without(p.confirmed, p.me), me] : p.confirmed,
                };
              })
            }>
            I&apos;m in
          </button>
          <button type="button" className="sq-btn sq-btn--ghost" disabled={pending} onClick={() =>
              run(() => answerInvite(plan.plan_id, false), undefined, (p) => ({
                ...p,
                myStatus: "declined",
                isMember: false,
                invited: without(p.invited, p.me),
              }))
            }>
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
            <button type="button" className="sq-btn sq-btn--sm sq-btn--ghost" disabled={pending} onClick={() =>
                run(() => leavePlan(plan.plan_id), () => setConfirming(false), (p) => ({
                  ...p,
                  myStatus: "left",
                  isMember: false,
                  confirmed: without(p.confirmed, p.me),
                }))
              }>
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
        <p className="font-bold">You asked to join. {shortName(plan.host)} will answer.</p>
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
  run: Run;
  onDone: () => void;
}) {
  const [message, setMessage] = useState(plan.myMessage ?? "");
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => requestToJoin(plan.plan_id, message), onDone, (p) => ({
          ...p,
          myStatus: "requested",
          myMessage: message.trim() || null,
        }));
      }}
    >
      <p className="font-bold">Ask {shortName(plan.host)} to join</p>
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
  run: Run;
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
      <p className="sq-muted">Inviting a squad invites the people in it right now.</p>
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
  run: Run;
}) {
  const requests = plan.pending.filter((p) => p.status === "requested");
  const invited = plan.pending.filter((p) => p.status === "invited");
  const waiting = plan.awaitingFriends;
  const links = plan.linkInvites;
  if (requests.length + invited.length + waiting.length + links.length === 0) return null;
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
                    onClick={() =>
                      run(() => answerRequest(plan.plan_id, r.participation_id, true), undefined, (p) => ({
                        ...p,
                        pending: p.pending.filter((x) => x.participation_id !== r.participation_id),
                        confirmed: [...without(p.confirmed, r.person.user_id), r.person],
                      }))
                    }
                    aria-label={`Accept ${fullName(r.person)}`}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="sq-btn sq-btn--sm sq-btn--ghost"
                    disabled={pending}
                    onClick={() =>
                      run(() => answerRequest(plan.plan_id, r.participation_id, false), undefined, (p) => ({
                        ...p,
                        pending: p.pending.filter((x) => x.participation_id !== r.participation_id),
                        confirmed: p.confirmed,
                      }))
                    }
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
      {links.length > 0 && (
        <section>
          <h3 className="sq-card-title mb-2">Invited via link ({links.length})</h3>
          <ul className="sq-card !py-1">
            {links.map((l) => (
              <li key={l.phone} className="flex items-center gap-3 py-2">
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-muted/50 text-[15px]"
                >
                  ✉️
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{formatPhone(l.phone)}</span>
                  <span className="sq-muted block">Invited via link, waiting to join</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="sq-muted mt-1.5 px-1">They get the invite once they sign up with this number.</p>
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
      data-tour="copy-link"
      className="sq-muted w-full py-1 font-semibold hover:underline"
      onClick={async () => {
        if (planId < 0) return; // the tour's demo plan has no link
        await navigator.clipboard?.writeText(`${window.location.origin}/homepage?plan=${planId}`).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Link copied" : "Copy link to this plan"}
    </button>
  );
}
