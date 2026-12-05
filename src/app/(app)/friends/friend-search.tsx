"use client";

import { useEffect, useState, useTransition } from "react";
import { searchUsers, sendFriendRequest, respondToRequest, type SearchResult } from "./actions";
import { PersonRow } from "@/components/person-row";

/** F3: find people by name, email or phone and add them */
export function FriendSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, startSearch] = useTransition();

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      startSearch(async () => setResults(await searchUsers(q)));
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const update = (userId: string, relation: SearchResult["relation"]) =>
    setResults((rs) => rs?.map((r) => (r.user_id === userId ? { ...r, relation } : r)) ?? null);

  return (
    <div>
      <label className="block">
        <span className="sr-only">Find friends</span>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length < 2) setResults(null);
          }}
          placeholder="Name, email or phone"
          autoComplete="off"
          className="sq-field"
        />
      </label>
      {results && (
        <ul className="mt-2" aria-live="polite" aria-busy={searching}>
          {results.length === 0 && !searching && (
            <li className="sq-muted py-3">No one found. Try their email or phone, or send them an invite.</li>
          )}
          {results.map((r) => (
            <PersonRow key={r.user_id} person={r} detail={r.email ?? r.phone ?? undefined}>
              <ResultAction result={r} onChange={(rel) => update(r.user_id, rel)} />
            </PersonRow>
          ))}
        </ul>
      )}
    </div>
  );
}

function ResultAction({
  result,
  onChange,
}: {
  result: SearchResult;
  onChange: (relation: SearchResult["relation"]) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (result.relation === "friends") return <span className="sq-tag sq-tag--free">Friends</span>;
  if (result.relation === "sent") return <span className="sq-tag sq-tag--soft">Requested</span>;

  const accepting = result.relation === "received" && result.friendship_id !== null;
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={`sq-btn sq-btn--sm ${accepting ? "sq-btn--confirm" : "sq-btn--primary"}`}
        onClick={() =>
          start(async () => {
            const res = accepting
              ? await respondToRequest(result.friendship_id!, true)
              : await sendFriendRequest(result.user_id);
            if (!res.ok) return setError(res.error);
            onChange(accepting || res.message === "You're friends now!" ? "friends" : "sent");
          })
        }
      >
        {accepting ? "Accept" : "Add"}
      </button>
      {error && <p className="sq-muted">{error}</p>}
    </div>
  );
}
