"use client";

import { useState } from "react";
import { Avatar } from "@/components/avatar";
import type { PlanDetail, PlaceSuggestion } from "@/lib/plans";
import { endPoll, openPoll, pickPlace, removeSuggestion, suggestPlace, vote, type PlanResult } from "./plan-actions";

type Run = (a: () => Promise<PlanResult>, after?: () => void) => void;

/**
 * DECISIONS "Location": two paths for the host.
 *  • Decide: set the place directly, or pick one of the suggestions. No poll.
 *  • Send a poll: from then on the group decides. The host votes like everyone else.
 *    The poll ends when everyone in the plan voted or the host ends it; the most votes
 *    becomes the place by itself. On a tie the host picks between the tied places.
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
  if (plan.poll === "open") return <Poll plan={plan} me={me} pending={pending} run={run} />;
  if (plan.poll === "tied") return <Tie plan={plan} pending={pending} run={run} />;
  return <Suggestions plan={plan} me={me} pending={pending} run={run} onSetDirectly={onSetDirectly} />;
}

// ---------------------------------------------------------------- before a poll

function Suggestions({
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

  return (
    <section className="space-y-3" aria-labelledby="place-ideas">
      <div>
        <h3 id="place-ideas" className="sq-card-title">Where should we go?</h3>
        <p className="sq-muted">
          {plan.isHost
            ? "Pick a place yourself, or send a poll and let the group decide."
            : `Suggest a place. ${plan.host.first_name} decides or sends a poll.`}
        </p>
      </div>

      {list.length > 0 && (
        <ul className="space-y-2">
          {list.map((s) => (
            <li key={s.suggestion_id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
              <Avatar user={s.by} size={28} />
              <div className="min-w-0 flex-1">
                <p className="font-bold break-words">{s.location}</p>
                <p className="sq-muted">{s.by.user_id === me ? "You suggested" : `${s.by.first_name} suggested`}</p>
              </div>
              {plan.isHost && (
                <button
                  type="button"
                  className="sq-btn sq-btn--sm sq-btn--primary"
                  disabled={pending}
                  onClick={() => run(() => pickPlace(plan.plan_id, s.suggestion_id))}
                >
                  Pick
                </button>
              )}
              {(s.by.user_id === me || plan.isHost) && (
                <button
                  type="button"
                  aria-label={`Remove ${s.location}`}
                  className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sky"
                  disabled={pending}
                  onClick={() => run(() => removeSuggestion(s.suggestion_id))}
                >
                  ×
                </button>
              )}
            </li>
          ))}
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
        <div className="space-y-2">
          {list.length >= 2 && (
            <button type="button" className="sq-btn sq-btn--primary" disabled={pending} onClick={() => run(() => openPoll(plan.plan_id))}>
              Send a poll · let the group decide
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

// ---------------------------------------------------------------- the poll

function Poll({ plan, me, pending, run }: { plan: PlanDetail; me: string; pending: boolean; run: Run }) {
  // My vote shows at once; the server's counts replace it on the next render from the server
  const [picked, setPicked] = useState<{ id: number; base: PlaceSuggestion[] } | null>(null);
  const [bounce, setBounce] = useState<number | null>(null);
  const optimistic = picked && picked.base === plan.suggestions ? picked.id : null;

  const options = plan.suggestions.map((s) => {
    let voters = s.voters;
    if (optimistic !== null) {
      voters = voters.filter((v) => v !== me);
      if (s.suggestion_id === optimistic) voters = [...voters, me];
    }
    return { ...s, voters };
  });
  const total = plan.confirmed.length + plan.invited.length;
  const voted = new Set(options.flatMap((o) => o.voters)).size;
  const people = new Map([...plan.confirmed, ...plan.invited].map((p) => [p.user_id, p]));
  const top = Math.max(0, ...options.map((o) => o.voters.length));

  const choose = (id: number) => {
    setBounce(id);
    if (options.find((o) => o.suggestion_id === id)?.voters.includes(me)) return;
    setPicked({ id, base: plan.suggestions });
    run(async () => {
      const res = await vote(id);
      if (!res.ok) setPicked(null);
      return res;
    });
  };

  const card = (o: (typeof options)[number], big: boolean) => {
    const mine = o.voters.includes(me);
    const share = voted ? o.voters.length / voted : 0;
    const leading = top > 0 && o.voters.length === top && options.filter((x) => x.voters.length === top).length === 1;
    return (
      <button
        key={o.suggestion_id}
        type="button"
        aria-pressed={mine}
        aria-label={`${o.location}: ${o.voters.length} ${o.voters.length === 1 ? "vote" : "votes"}${mine ? ", your vote" : ""}`}
        onClick={() => choose(o.suggestion_id)}
        disabled={pending && !mine}
        onAnimationEnd={() => setBounce(null)}
        className={`${bounce === o.suggestion_id ? "sq-bounce" : ""} relative flex flex-col justify-between overflow-hidden rounded-3xl p-4 text-left transition-shadow ${
          big ? "min-h-44 flex-1" : "min-h-40 w-[62%] shrink-0 snap-center"
        } ${mine ? "bg-blue text-white shadow-lg ring-4 ring-blue/30" : "bg-white text-navy shadow-sm"}`}
      >
        <span className="relative space-y-1">
          {mine && (
            <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[12px] font-bold text-blue">Your vote ✓</span>
          )}
          <span className={`block text-[19px] leading-tight font-extrabold break-words ${big ? "" : "line-clamp-3"}`}>{o.location}</span>
          <span className={`block text-[13px] font-semibold ${mine ? "text-white/80" : "text-muted"}`}>
            {o.by.user_id === me ? "Your idea" : `${o.by.first_name}'s idea`}
          </span>
        </span>
        <span className="relative mt-3 block space-y-1.5">
          <span className="flex items-center justify-between text-[14px] font-bold">
            <span>
              {o.voters.length} {o.voters.length === 1 ? "vote" : "votes"}
              {leading ? " · leading" : ""}
            </span>
            <span className="flex -space-x-1.5">
              {o.voters.slice(0, 4).map((id) => {
                const p = people.get(id);
                return p ? <Avatar key={id} user={p} size={20} /> : null;
              })}
            </span>
          </span>
          <span className={`block h-2.5 overflow-hidden rounded-full ${mine ? "bg-white/30" : "bg-sky"}`}>
            <span
              className={`block h-full rounded-full transition-[width] duration-500 ease-out ${mine ? "bg-white" : "bg-green"}`}
              style={{ width: `${share * 100}%` }}
            />
          </span>
        </span>
      </button>
    );
  };

  return (
    <section className="space-y-3" aria-labelledby="place-poll">
      <div>
        <h3 id="place-poll" className="sq-card-title">
          {options.length === 2 ? "This or that?" : "Where should we go?"}
        </h3>
        <p className="sq-muted">
          Tap your pick. You can change it until the poll ends. {voted} of {total} voted.
        </p>
      </div>

      {options.length === 2 ? (
        <div className="relative flex items-stretch gap-3">
          {card(options[0], true)}
          <span
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 z-10 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-navy text-[14px] font-black text-white ring-4 ring-lavender"
          >
            VS
          </span>
          {card(options[1], true)}
        </div>
      ) : (
        <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2" role="group" aria-label="Places to vote on">
          {options.map((o) => card(o, false))}
        </div>
      )}

      <p className="sq-muted">
        The poll ends when everyone voted{plan.isHost ? " or when you end it" : ""}. The most votes wins.
      </p>
      {plan.isHost && (
        <button
          type="button"
          className="sq-btn sq-btn--secondary"
          disabled={pending}
          onClick={() => {
            if (confirm("End the poll now? The most votes wins.")) run(() => endPoll(plan.plan_id));
          }}
        >
          End poll
        </button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- a tie

function Tie({ plan, pending, run }: { plan: PlanDetail; pending: boolean; run: Run }) {
  const top = Math.max(0, ...plan.suggestions.map((s) => s.voters.length));
  const tied = plan.suggestions.filter((s) => s.voters.length === top);
  return (
    <section className="space-y-3" aria-labelledby="place-tie">
      <div>
        <h3 id="place-tie" className="sq-card-title">It&apos;s a tie!</h3>
        <p className="sq-muted">
          {plan.isHost
            ? "The poll is over. You pick between the tied places."
            : `The poll is over. ${plan.host.first_name} picks between the tied places.`}
        </p>
      </div>
      <ul className="space-y-2">
        {tied.map((s) => (
          <li key={s.suggestion_id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold break-words">{s.location}</p>
              <p className="sq-muted">
                {s.voters.length} {s.voters.length === 1 ? "vote" : "votes"}
              </p>
            </div>
            {plan.isHost && (
              <button
                type="button"
                className="sq-btn sq-btn--sm sq-btn--primary"
                disabled={pending}
                onClick={() => run(() => pickPlace(plan.plan_id, s.suggestion_id))}
              >
                Pick
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
