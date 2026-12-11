"use client";

import { useDemo } from "@/components/tour/tour-provider";
import { useState, useTransition } from "react";
import { searchByPhone, sendFriendRequest, respondToRequest, type SearchResult } from "./friend-actions";
import { InviteToSquadle } from "@/components/invite-to-squadle";
import { PersonRow } from "@/components/person-row";

/** Find people by their full phone number and add them */
export function FriendSearch() {
  const demo = useDemo();
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searching, startSearch] = useTransition();

  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (demo) return; // the product tour shows the field, it doesn't search
          startSearch(async () => setResult(await searchByPhone(phone)));
        }}
      >
        <label className="min-w-0 flex-1" data-tour="friend-phone">
          <span className="sr-only">Friend&apos;s phone number</span>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setResult(null);
            }}
            placeholder="Friend's phone number"
            autoComplete="off"
            className="sq-field"
          />
        </label>
        <button type="submit" className="sq-btn sq-btn--primary !w-auto px-5" disabled={searching || !phone.trim()} aria-busy={searching}>
          {searching ? "…" : "Find"}
        </button>
      </form>
      <div aria-live="polite">
        {result && !result.found && (
          <div className="mt-3 space-y-2">
            <p className="sq-muted">{result.error ?? "No one with this number is on Squadle yet."}</p>
            {!result.error && <InviteToSquadle phone={phone} />}
          </div>
        )}
        {result?.found && (
          <ul className="mt-2">
            <PersonRow person={result}>
              <ResultAction result={result} onChange={(relation) => setResult({ ...result, relation })} />
            </PersonRow>
          </ul>
        )}
      </div>
    </div>
  );
}

type Found = Extract<SearchResult, { found: true }>;

function ResultAction({ result, onChange }: { result: Found; onChange: (r: Found["relation"]) => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (result.relation === "self") return <span className="sq-tag sq-tag--soft">That&apos;s you</span>;
  if (result.relation === "friends") return <span className="sq-tag sq-tag--free">Friends</span>;
  if (result.relation === "sent") return <span className="sq-tag sq-tag--soft">Requested</span>;

  const accepting = result.relation === "received" && result.friendship_id !== null;
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        className={`sq-btn sq-btn--sm ${accepting ? "sq-btn--confirm" : "sq-btn--primary"}`}
        onClick={() =>
          start(async () => {
            const res = accepting
              ? await respondToRequest(result.friendship_id!, true)
              : await sendFriendRequest(result.user_id);
            if (!res.ok) return setError(res.error);
            onChange(accepting || res.message === "friends" ? "friends" : "sent");
          })
        }
      >
        {accepting ? "Accept" : "Add friend"}
      </button>
      {error && <p className="sq-muted">{error}</p>}
    </div>
  );
}
