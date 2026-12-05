"use client";

import { useState } from "react";
import { Avatar } from "@/components/avatar";
import type { PlanDetail } from "@/lib/plans";
import { openPoll, pickPlace, removeSuggestion, suggestPlace, vote, type PlanResult } from "./plan-actions";

type Run = (a: () => Promise<PlanResult>, after?: () => void) => void;

/**
 * DECISIONS "Location suggestions": anyone in the plan suggests places; the host picks one,
 * sets the place directly, or sends a poll (one vote each, changeable) and closes it by picking.
 */
export function PlaceSection({
  plan,
  me,
  pending,
  run,
  onSetDirectly,
}: {
  plan: PlanDetail;
  me: string;
  pending: boolean;
  run: Run;
  onSetDirectly: () => void;
}) {
  const [place, setPlace] = useState("");
  const list = plan.suggestions;
  const poll = plan.pollOpen;
  const most = Math.max(0, ...list.map((s) => s.voters.length));
  const totalVotes = list.reduce((n, s) => n + s.voters.length, 0);
  // While a poll is open, the most votes first
  const shown = poll ? [...list].sort((a, b) => b.voters.length - a.voters.length) : list;

  return (
    <section className="space-y-3" aria-labelledby="place-ideas">
      <div>
        <h3 id="place-ideas" className="sq-card-title">
          {poll ? "Vote for a place" : "Where should we go?"}
        </h3>
        <p className="sq-muted">
          {poll
            ? plan.isHost
              ? "Everyone in the plan can vote. Pick the place to close the poll."
              : `One vote each, and you can change it. ${plan.host.first_name} picks the final place.`
            : plan.isHost
              ? "Suggest places, pick one, or send a poll."
              : `Suggest a place. ${plan.host.first_name} decides.`}
        </p>
      </div>

      {shown.length > 0 && (
        <ul className="space-y-2">
          {shown.map((s) => {
            const mine = s.voters.includes(me);
            const share = totalVotes ? s.voters.length / totalVotes : 0;
            return (
              <li key={s.suggestion_id} className={`relative overflow-hidden rounded-2xl bg-white p-3 ${mine ? "ring-2 ring-blue" : ""}`}>
                {poll && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 bg-[#E3F8F1] transition-[width]"
                    style={{ width: `${share * 100}%` }}
                  />
                )}
                <div className="relative flex items-start gap-3">
                  <Avatar user={s.by} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold break-words">{s.location}</p>
                    <p className="sq-muted">
                      {s.by.user_id === me ? "You suggested" : `${s.by.first_name} suggested`}
                      {poll && ` · ${s.voters.length} ${s.voters.length === 1 ? "vote" : "votes"}`}
                      {poll && s.voters.length === most && most > 0 && " · leading"}
                    </p>
                  </div>
                  {(s.by.user_id === me || plan.isHost) && (
                    <button
                      type="button"
                      aria-label={`Remove ${s.location}`}
                      className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sky"
                      disabled={pending}
                      onClick={() => run(() => removeSuggestion(s.suggestion_id))}
                    >
                      ×
                    </button>
                  )}
                </div>
                {(poll || plan.isHost) && (
                  <div className="relative mt-2 flex justify-end gap-2">
                    {poll && (
                      <button
                        type="button"
                        aria-pressed={mine}
                        className={`sq-btn sq-btn--sm ${mine ? "sq-btn--confirm" : "sq-btn--secondary"}`}
                        disabled={pending || mine}
                        onClick={() => run(() => vote(s.suggestion_id))}
                      >
                        {mine ? "Your vote ✓" : "Vote"}
                      </button>
                    )}
                    {plan.isHost && (
                      <button
                        type="button"
                        className="sq-btn sq-btn--sm sq-btn--primary"
                        disabled={pending}
                        onClick={() => run(() => pickPlace(plan.plan_id, s.suggestion_id))}
                      >
                        {poll ? "Pick this one" : "Pick"}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => suggestPlace(plan.plan_id, place), () => setPlace(""));
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">Suggest a place</span>
          <input
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            maxLength={120}
            placeholder="Suggest a place"
            className="sq-field !bg-white"
          />
        </label>
        <button type="submit" className="sq-btn sq-btn--secondary !w-auto px-5" disabled={pending || !place.trim()}>
          Add
        </button>
      </form>

      {plan.isHost && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {!poll && list.length >= 2 && (
            <button type="button" className="sq-btn sq-btn--sm sq-btn--primary" disabled={pending} onClick={() => run(() => openPoll(plan.plan_id))}>
              Send a poll
            </button>
          )}
          <button type="button" className="sq-muted font-semibold hover:underline" onClick={onSetDirectly}>
            Or set the place yourself
          </button>
        </div>
      )}
    </section>
  );
}
