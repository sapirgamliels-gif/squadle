"use client";

import { useState, useTransition } from "react";
import { addMember, leaveGroup, removeMember, setRole } from "../actions";

/** F8: an admin adds a friend */
export function AddMemberButton({ groupId, userId }: { groupId: number; userId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        className="sq-btn sq-btn--sm sq-btn--primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await addMember(groupId, userId);
            setError(res.ok ? null : res.error);
          })
        }
      >
        {pending ? "Adding…" : "Add"}
      </button>
      {error && <p className="sq-muted mt-1 max-w-40 text-right">{error}</p>}
    </div>
  );
}

/** Admin actions on another member: make admin / member, or remove (F10), with an "are you sure" step */
export function MemberActions({
  groupId,
  userId,
  name,
  role,
}: {
  groupId: number;
  userId: string;
  name: string;
  role: "admin" | "member";
}) {
  const [open, setOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await action();
      if (!res.ok) return setError(res.error ?? "That didn't go through. Try again");
      setError(null);
      setOpen(false);
      setConfirmRemove(false);
    });

  if (!open)
    return (
      <button
        type="button"
        aria-label={`Manage ${name}`}
        className="sq-muted cursor-pointer px-2 text-xl font-bold leading-none hover:text-navy"
        onClick={() => setOpen(true)}
      >
        ···
      </button>
    );

  return (
    <div className="flex flex-col items-end gap-1.5">
      {confirmRemove ? (
        <button
          type="button"
          className="sq-btn sq-btn--sm sq-btn--ghost"
          disabled={pending}
          onClick={() => run(() => removeMember(groupId, userId))}
        >
          {pending ? "…" : `Remove ${name}`}
        </button>
      ) : (
        <>
          <button
            type="button"
            className="cursor-pointer font-semibold text-blue hover:underline"
            disabled={pending}
            onClick={() => run(() => setRole(groupId, userId, role === "admin" ? "member" : "admin"))}
          >
            {pending ? "…" : role === "admin" ? "Make member" : "Make admin"}
          </button>
          <button
            type="button"
            className="cursor-pointer font-semibold text-pink hover:underline"
            onClick={() => setConfirmRemove(true)}
          >
            Remove
          </button>
        </>
      )}
      <button
        type="button"
        className="sq-muted cursor-pointer hover:underline"
        onClick={() => {
          setOpen(false);
          setConfirmRemove(false);
          setError(null);
        }}
      >
        Cancel
      </button>
      {error && <p className="sq-muted max-w-40 text-right">{error}</p>}
    </div>
  );
}

/** F10: leave the group. The last admin is asked to make someone else admin first. */
export function LeaveButton({
  groupId,
  blocked,
  lastMember,
}: {
  groupId: number;
  blocked: boolean;
  lastMember: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (blocked)
    return <p className="sq-muted">You&apos;re the only admin. Make someone else admin before you leave.</p>;

  if (!asking)
    return (
      <button type="button" className="sq-btn sq-btn--ghost" onClick={() => setAsking(true)}>
        Leave group
      </button>
    );

  return (
    <div className="sq-card space-y-3">
      <p className="font-semibold">
        {lastMember
          ? "You're the last one here, so the group will be deleted. Leave anyway?"
          : "Leave this group? Your marks in its open plans will be removed."}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="sq-btn sq-btn--primary flex-1"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await leaveGroup(groupId);
              if (res && !res.ok) setError(res.error);
            })
          }
        >
          {pending ? "Leaving…" : "Yes, leave"}
        </button>
        <button type="button" className="sq-btn sq-btn--secondary flex-1" onClick={() => setAsking(false)}>
          Stay
        </button>
      </div>
      {error && <p className="sq-muted">{error}</p>}
    </div>
  );
}
