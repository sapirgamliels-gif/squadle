"use client";

import { useState, useTransition } from "react";
import { searchByPhone, type SearchResult } from "@/app/(app)/profile/friend-actions";
import { InviteToSquadle } from "@/components/invite-to-squadle";
import { PersonRow } from "@/components/person-row";
import type { Person } from "@/lib/types";

type Found = Extract<SearchResult, { found: true }>;

/**
 * DECISIONS: invite someone by phone right from a plan, friend or not.
 * A friend is simply invited; anyone else gets a friend request with the
 * invite waiting on it (they see the plan once they accept).
 */
export function InviteByPhone({
  onPick,
  pickedIds,
  busy = false,
  planId,
  onInvitedToSquadle,
}: {
  /** friend: invite now · new: friend request + invite once accepted */
  onPick: (person: Person, kind: "friend" | "new") => void;
  /** People already in the invite list (or the plan) */
  pickedIds: string[];
  busy?: boolean;
  /** The plan they're invited to (when it already exists) */
  planId?: number;
  /** Someone not on Squadle got my join link */
  onInvitedToSquadle?: (phone: string) => void;
}) {
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, start] = useTransition();

  const search = () => start(async () => setResult(await searchByPhone(phone)));

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Phone number</span>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setResult(null);
            }}
            onKeyDown={(e) => {
              // Inside the plan form: Enter searches instead of saving the plan
              if (e.key === "Enter") {
                e.preventDefault();
                if (phone.trim()) search();
              }
            }}
            placeholder="Or find someone by phone"
            autoComplete="off"
            className="sq-field !bg-white"
          />
        </label>
        <button
          type="button"
          className="sq-btn sq-btn--secondary !w-auto px-5"
          disabled={searching || !phone.trim()}
          aria-busy={searching}
          onClick={search}
        >
          {searching ? "…" : "Find"}
        </button>
      </div>
      <div aria-live="polite">
        {result && !result.found && (
          <div className="space-y-2 px-1 pt-1">
            <p className="sq-muted">{result.error ?? "No one with this number is on Squadle yet."}</p>
            {!result.error && <InviteToSquadle phone={phone} planId={planId} onInvited={onInvitedToSquadle} />}
          </div>
        )}
        {result?.found && (
          <ul>
            <Result
              result={result}
              picked={pickedIds.includes(result.user_id)}
              busy={busy}
              onPick={(kind) => {
                onPick(result, kind);
                setPhone("");
                setResult(null);
              }}
            />
          </ul>
        )}
      </div>
    </div>
  );
}

function Result({
  result,
  picked,
  busy,
  onPick,
}: {
  result: Found;
  picked: boolean;
  busy: boolean;
  onPick: (kind: "friend" | "new") => void;
}) {
  if (result.relation === "self")
    return (
      <PersonRow person={result}>
        <span className="sq-tag sq-tag--soft">That&apos;s you</span>
      </PersonRow>
    );
  if (picked)
    return (
      <PersonRow person={result}>
        <span className="sq-tag sq-tag--soft">Invited</span>
      </PersonRow>
    );
  const friend = result.relation === "friends";
  return (
    <PersonRow
      person={result}
      detail={friend ? "Your friend" : "Not friends yet"}
    >
      <button
        type="button"
        className="sq-btn sq-btn--sm sq-btn--primary"
        disabled={busy}
        onClick={() => onPick(friend ? "friend" : "new")}
      >
        {friend ? "Invite" : "Add & invite"}
      </button>
    </PersonRow>
  );
}
