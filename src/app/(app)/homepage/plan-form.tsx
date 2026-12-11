"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AudiencePicker, PeoplePicker, type Audience, type GroupOption } from "@/components/audience-picker";
import { Avatar } from "@/components/avatar";
import { InviteByPhone } from "@/components/invite-by-phone";
import { fullName } from "@/lib/format";
import { dayLabel, hhmm, todayIL } from "@/lib/calendar";
import type { PlanDetail } from "@/lib/plans";
import type { Person } from "@/lib/types";
import { createPlan, findFreeTogether, updatePlan, type FreeTogether } from "./plan-actions";

export type PlanFormStart = { date?: string; time?: string; friendIds?: string[] };

/**
 * Make a plan or edit one (SPEC 3.2, DECISIONS: only the title is required; date, time,
 * place and invitees can come later). New plans also pick invitees, and see when all of
 * them are free.
 */
export function PlanForm({
  plan,
  start,
  friends,
  groups,
  onSaved,
  onCancel,
}: {
  plan?: PlanDetail;
  start?: PlanFormStart;
  friends: Person[];
  groups: GroupOption[];
  onSaved: (planId: number) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(plan?.title ?? "");
  const [date, setDate] = useState(plan?.plan_date ?? start?.date ?? "");
  const [time, setTime] = useState(plan?.start_time ? hhmm(plan.start_time) : (start?.time ?? ""));
  const [location, setLocation] = useState(plan?.location ?? "");
  // Once a poll is out the place is the group's (DECISIONS "Location")
  const placeLocked = plan?.poll !== undefined && plan.poll !== "none";
  const [audience, setAudience] = useState<Audience>({
    visibility: plan?.visibility ?? "all_friends",
    groupIds: plan?.audience?.groupIds ?? [],
    friendIds: plan?.audience?.friendIds ?? [],
  });
  const [inviteGroups, setInviteGroups] = useState<number[]>([]);
  const [inviteFriends, setInviteFriends] = useState<string[]>(start?.friendIds ?? []);
  // Found by phone, not friends yet: they get a friend request with the invite waiting on it
  const [newFriends, setNewFriends] = useState<Person[]>([]);
  // Not on Squadle yet: got my join link; the new plan is added to it
  const [invitedPhones, setInvitedPhones] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startSaving] = useTransition();

  // Everyone invited right now (groups copied once, at saving)
  const invitees = useMemo(() => {
    const ids = new Set(inviteFriends);
    for (const g of groups) if (inviteGroups.includes(g.group_id)) g.member_ids.forEach((id) => ids.add(id));
    return [...ids].sort();
  }, [inviteFriends, inviteGroups, groups]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startSaving(async () => {
          const details = { title, date, time, location };
          const res = plan
            ? await updatePlan(plan.plan_id, details, audience)
            : await createPlan(details, audience, {
                groupIds: inviteGroups,
                friendIds: inviteFriends,
                newFriendIds: newFriends.map((p) => p.user_id),
                invitePhones: invitedPhones,
              });
          if (!res.ok) return setError(res.error);
          onSaved(plan?.plan_id ?? res.planId!);
        });
      }}
    >
      <label className="block">
        <span className="sq-label">What&apos;s the plan?</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          required
          placeholder="Pizza night"
          className="sq-field !bg-white"
        />
      </label>

      {!plan && (
        <fieldset className="space-y-2">
          <legend className="sq-label">
            Invite
          </legend>
          <PeoplePicker
            groups={groups}
            friends={friends}
            groupIds={inviteGroups}
            friendIds={inviteFriends}
            onChange={(g, f) => {
              setInviteGroups(g);
              setInviteFriends(f);
            }}
          />
          <InviteByPhone
            onInvitedToSquadle={(phone) => setInvitedPhones((list) => (list.includes(phone) ? list : [...list, phone]))}
            pickedIds={[...invitees, ...newFriends.map((p) => p.user_id)]}
            onPick={(person, kind) =>
              kind === "friend"
                ? setInviteFriends((ids) => [...ids, person.user_id])
                : setNewFriends((list) => [...list, person])
            }
          />
          {invitedPhones.length > 0 && (
            <p className="sq-muted">
              Invited to Squadle: {invitedPhones.join(", ")}. Joins once they sign up.
            </p>
          )}
          {newFriends.length > 0 && (
            <div className="space-y-1.5">
              <ul className="flex flex-wrap gap-1.5">
                {newFriends.map((p) => (
                  <li key={p.user_id} className="flex items-center gap-1.5 rounded-full bg-white py-1 pr-2 pl-1">
                    <Avatar user={p} size={24} />
                    <span className="text-[15px] font-semibold">{fullName(p)}</span>
                    <button
                      type="button"
                      aria-label={`Don't invite ${fullName(p)}`}
                      className="px-1 text-muted hover:text-navy"
                      onClick={() => setNewFriends((list) => list.filter((x) => x.user_id !== p.user_id))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <p className="sq-muted">
                Friend request first
              </p>
            </div>
          )}
          <FreeTogetherHint
            invitees={invitees}
            onPick={(w) => {
              setDate(w.date);
              setTime(w.start);
            }}
          />
        </fieldset>
      )}

      {/* Empty date, time or place: left open, and everyone helps decide */}
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="sq-label">Date</span>
          <OpenField empty={!date}>
            <input
              type="date"
              min={todayIL()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`sq-field !bg-white ${date ? "" : "text-transparent focus:text-navy"}`}
            />
          </OpenField>
        </label>
        <label className="block">
          <span className="sq-label">Time</span>
          <OpenField empty={!time}>
            <input
              type="time"
              step={900}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              disabled={!date}
              className={`sq-field !bg-white ${time ? "" : "text-transparent focus:text-navy"}`}
            />
          </OpenField>
        </label>
      </div>
      <label className="block">
        <span className="sq-label">Place</span>
        <input
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          maxLength={120}
          placeholder={placeLocked ? "The squad is voting in a poll" : "Open – decide together"}
          disabled={placeLocked}
          className="sq-field !bg-white disabled:opacity-60"
        />
      </label>

      <AudiencePicker
        value={audience}
        onChange={setAudience}
        groups={groups}
        friends={friends}
        legend="Who can see it and ask to join"
      />

      {error && (
        <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="sq-btn sq-btn--primary" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : plan ? "Save changes" : "Make the plan"}
        </button>
        <button type="button" className="sq-btn sq-btn--ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** DECISIONS: after the host picks invitees, show when all of them are free */
function FreeTogetherHint({ invitees, onPick }: { invitees: string[]; onPick: (w: FreeTogether) => void }) {
  const [result, setResult] = useState<{ key: string; windows: FreeTogether[] } | null>(null);
  const [, start] = useTransition();
  const key = invitees.join();

  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => {
      start(async () => setResult({ key, windows: await findFreeTogether(key.split(",")) }));
    }, 350);
    return () => clearTimeout(timer);
  }, [key]);

  if (!key) return null;
  if (!result || result.key !== key) return <p className="sq-muted">Checking when they&apos;re free…</p>;
  const everyone = invitees.length === 1 ? "they're" : `all ${invitees.length} are`;
  if (result.windows.length === 0)
    return <p className="sq-muted">No time in the next 60 days when {everyone} free (from the free time they share with you).</p>;
  return (
    <div className="rounded-2xl bg-[#D7F5EA] p-3">
      <p className="mb-2 font-semibold">When {everyone} free:</p>
      <div className="flex flex-wrap gap-2">
        {result.windows.map((w) => (
          <button
            key={`${w.date}-${w.start}`}
            type="button"
            onClick={() => onPick(w)}
            className="rounded-full bg-white px-3 py-1.5 text-[14px] font-semibold hover:ring-2 hover:ring-green"
          >
            {dayLabel(w.date).replace(/^(\w{3})\w*/, "$1")} · {w.start}–{w.end}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A date or time field that's still empty reads "Open" (native date/time fields have no placeholder) */
function OpenField({ empty, children }: { empty: boolean; children: React.ReactNode }) {
  return (
    <span className="group relative block">
      {children}
      {empty && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted/80 group-focus-within:hidden"
        >
          Open
        </span>
      )}
    </span>
  );
}
