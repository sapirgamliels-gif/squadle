"use client";

import { useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { BottomSheet } from "@/components/bottom-sheet";
import type { PlanDetail, PlaceSuggestion } from "@/lib/plans";
import type { Person } from "@/lib/types";
import { endPoll, openPoll, pickPlace, removeSuggestion, suggestPlace, vote } from "./plan-actions";
import { meIn, type Run } from "./plan-run";
import { shortName } from "@/lib/format";


/**
 * DECISIONS "Location": the places are game cards for everyone, the host included.
 *  • Before a poll the host taps a card to go with it (a small confirm), or sends a poll.
 *  • In a poll everyone, the host too, taps a card to vote; the host can also end the poll.
 *    It ends when everyone voted or the host ends it; the most votes becomes the place.
 *    On a tie the host picks between the tied places.
 * 2 places: side by side with VS. 3+: a stacked deck to swipe through (swiping never votes).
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
  return <BeforePoll plan={plan} me={me} pending={pending} run={run} onSetDirectly={onSetDirectly} />;
}

// ---------------------------------------------------------------- cards

type Option = PlaceSuggestion;

/** One place as a card. With votes: the count, who voted and a bar that fills */
function CardFace({
  o,
  me,
  people,
  votes,
  mine,
  onRemove,
}: {
  o: Option;
  me: string;
  people: Map<string, Person>;
  /** Share of all votes (0–1); null = no poll yet */
  votes: { share: number; leading: boolean } | null;
  mine: boolean;
  onRemove?: () => void;
}) {
  return (
    <>
      <span className="relative block space-y-1">
        {mine && <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[12px] font-bold text-blue">Your vote ✓</span>}
        <span className="block pr-6 text-[19px] leading-tight font-extrabold break-words">{o.location}</span>
        <span className={`flex items-center gap-1.5 text-[13px] font-semibold ${mine ? "text-white/80" : "text-muted"}`}>
          <Avatar user={o.by} size={18} />
          {o.by.user_id === me ? "Your idea" : `${shortName(o.by)}'s idea`}
        </span>
      </span>
      {votes && (
        <span className="relative mt-3 block space-y-1.5">
          <span className="flex items-center justify-between text-[14px] font-bold">
            <span>
              {o.voters.length} {o.voters.length === 1 ? "vote" : "votes"}
              {votes.leading ? " · leading" : ""}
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
              style={{ width: `${votes.share * 100}%` }}
            />
          </span>
        </span>
      )}
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Remove ${o.location}`}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              onRemove();
            }
          }}
          className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full text-[18px] text-muted hover:bg-sky"
        >
          ×
        </span>
      )}
    </>
  );
}

/**
 * The places as a game: 1 → one card, 2 → side by side with VS, 3+ → a stacked deck.
 * Tapping a card calls onTap (vote, or the host's "go with it"); swiping the deck only moves.
 */
function Cards({
  options,
  me,
  people,
  inPoll,
  onTap,
  canRemove,
  onRemove,
}: {
  options: Option[];
  me: string;
  people: Map<string, Person>;
  inPoll: boolean;
  onTap?: (o: Option) => void;
  /** Before a poll: the suggester and the host can remove a place */
  canRemove?: (o: Option) => boolean;
  onRemove?: (o: Option) => void;
}) {
  const [bounce, setBounce] = useState<number | null>(null);
  const total = options.reduce((n, o) => n + o.voters.length, 0);
  const top = Math.max(0, ...options.map((o) => o.voters.length));
  const leaders = options.filter((o) => o.voters.length === top).length;

  const tap = (o: Option) => {
    if (!onTap) return;
    setBounce(o.suggestion_id);
    onTap(o);
  };
  const face = (o: Option) => {
    const mine = inPoll && o.voters.includes(me);
    return (
      <CardFace
        o={o}
        me={me}
        people={people}
        mine={mine}
        votes={inPoll ? { share: total ? o.voters.length / total : 0, leading: top > 0 && o.voters.length === top && leaders === 1 } : null}
        onRemove={onRemove && canRemove?.(o) ? () => onRemove(o) : undefined}
      />
    );
  };
  const cardClass = (o: Option) => {
    const mine = inPoll && o.voters.includes(me);
    return `${bounce === o.suggestion_id ? "sq-bounce" : ""} relative flex flex-col justify-between overflow-hidden rounded-3xl p-4 text-left transition-shadow ${
      mine ? "bg-blue text-white shadow-lg ring-4 ring-blue/30" : "bg-white text-navy shadow-sm"
    } ${onTap ? "cursor-pointer" : ""}`;
  };
  const label = (o: Option) =>
    `${o.location}${inPoll ? `: ${o.voters.length} ${o.voters.length === 1 ? "vote" : "votes"}${o.voters.includes(me) ? ", your vote" : ""}` : ""}`;

  if (options.length <= 2)
    return (
      <div className="relative flex items-stretch gap-3">
        {options.map((o) => (
          <div
            key={o.suggestion_id}
            role={onTap ? "button" : undefined}
            tabIndex={onTap ? 0 : undefined}
            aria-label={label(o)}
            aria-pressed={inPoll ? o.voters.includes(me) : undefined}
            onClick={() => tap(o)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), tap(o))}
            onAnimationEnd={() => setBounce(null)}
            className={`${cardClass(o)} ${inPoll ? "min-h-44" : "min-h-32"} flex-1`}
          >
            {face(o)}
          </div>
        ))}
        {options.length === 2 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 z-10 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-navy text-[14px] font-black text-white ring-4 ring-lavender"
          >
            VS
          </span>
        )}
      </div>
    );

  return <Deck tall={inPoll} options={options} label={label} cardClass={cardClass} face={face} onTap={tap} onBounceEnd={() => setBounce(null)} />;
}

/** 3+ places: a stack of cards; the ones behind peek out. Swipe (or the dots) to flip; tap to vote. */
function Deck({
  tall,
  options,
  label,
  cardClass,
  face,
  onTap,
  onBounceEnd,
}: {
  /** With votes the cards need room for the bar */
  tall: boolean;
  options: Option[];
  label: (o: Option) => string;
  cardClass: (o: Option) => string;
  face: (o: Option) => React.ReactNode;
  onTap: (o: Option) => void;
  onBounceEnd: () => void;
}) {
  const [at, setAt] = useState(0);
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const index = Math.min(at, options.length - 1);
  const go = (i: number) => setAt(Math.max(0, Math.min(options.length - 1, i)));

  return (
    <div className="space-y-2">
      <div
        className={`relative ${tall ? "h-48" : "h-36"} touch-pan-y px-7 select-none`}
        role="group"
        aria-roledescription="card deck"
        aria-label={`Places, ${index + 1} of ${options.length}`}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const x = e.clientX - d.x;
          if (!d.moved && Math.abs(x) > 8 && Math.abs(x) > Math.abs(e.clientY - d.y)) {
            d.moved = true;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }
          if (d.moved) setDx(x);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          setDx(0);
          if (!d) return;
          if (d.moved) {
            const x = e.clientX - d.x;
            if (x < -50) go(index + 1);
            else if (x > 50) go(index - 1);
          } else if ((e.target as HTMLElement).closest("[data-top]")) onTap(options[index]);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDx(0);
        }}
      >
        {options.map((o, k) => {
          const rel = k - index;
          const hidden = Math.abs(rel) > 2;
          const top = rel === 0;
          // The card on top follows the finger; the ones behind peek out at the sides
          const transform = top
            ? `translateX(${dx}px) rotate(${dx / 25}deg)`
            : `translateX(${rel * 24}px) rotate(${rel * 3}deg) scale(${1 - Math.abs(rel) * 0.07})`;
          return (
            <div
              key={o.suggestion_id}
              data-top={top ? "" : undefined}
              role={top ? "button" : undefined}
              tabIndex={top ? 0 : -1}
              aria-hidden={!top}
              aria-label={top ? label(o) : undefined}
              onKeyDown={(e) => top && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onTap(o))}
              onAnimationEnd={onBounceEnd}
              className={`${cardClass(o)} !absolute inset-y-0 right-7 left-7 ${top ? "" : "pointer-events-none"} ${
                dx ? "" : "transition-transform duration-300"
              }`}
              style={{
                transform,
                zIndex: 10 - Math.abs(rel),
                opacity: hidden ? 0 : top ? 1 : 0.85,
                filter: top ? undefined : "brightness(0.97)",
              }}
            >
              {face(o)}
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-center gap-3">
        <span className="text-[13px] font-bold text-muted" aria-live="polite">
          {index + 1} of {options.length}
        </span>
        <span className="flex gap-1.5">
          {options.map((o, k) => (
            <button
              key={o.suggestion_id}
              type="button"
              aria-label={`Show ${o.location}`}
              aria-current={k === index}
              onClick={() => go(k)}
              className={`h-2 rounded-full transition-all ${k === index ? "w-5 bg-navy" : "w-2 bg-navy/25"}`}
            />
          ))}
        </span>
      </div>
    </div>
  );
}

const peopleOf = (plan: PlanDetail) => new Map([...plan.confirmed, ...plan.invited].map((p) => [p.user_id, p]));

// ---------------------------------------------------------------- before a poll

function BeforePoll({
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
  const [confirm, setConfirm] = useState<Option | null>(null);
  const list = plan.suggestions;

  return (
    <section className="space-y-3" aria-labelledby="place-ideas" data-tour="place">
      <div>
        <h3 id="place-ideas" className="sq-card-title">Where should we go?</h3>
        <p className="sq-muted">
          {plan.isHost
            ? list.length > 0
              ? "Tap a place to go with it, or send a poll and let everyone decide."
              : "Suggest places, or set the place yourself."
            : `Suggest a place. ${shortName(plan.host)} decides or sends a poll.`}
        </p>
      </div>

      {list.length > 0 && (
        <Cards
          options={list}
          inPoll={false}
          me={me}
          people={peopleOf(plan)}
          onTap={plan.isHost ? (o) => setConfirm(o) : undefined}
          canRemove={(o) => o.by.user_id === me || plan.isHost}
          onRemove={(o) =>
            run(() => removeSuggestion(plan.plan_id, o.suggestion_id), undefined, (p) => ({
              ...p,
              suggestions: p.suggestions.filter((x) => x.suggestion_id !== o.suggestion_id),
            }))
          }
        />
      )}

      {plan.isHost && list.length >= 2 && (
        <button type="button" className="sq-btn sq-btn--primary" disabled={pending} onClick={() => run(() => openPoll(plan.plan_id))}>
          Send a poll
        </button>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const text = place.trim();
          const by = meIn(plan);
          setPlace("");
          // The card shows at once; the server's version replaces it
          run(
            () => suggestPlace(plan.plan_id, text),
            undefined,
            by ? (p) => ({ ...p, suggestions: [...p.suggestions, { suggestion_id: -Date.now(), location: text, by, voters: [] }] }) : undefined,
          );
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
        <button type="button" className="sq-muted font-semibold hover:underline" onClick={onSetDirectly}>
          Or set the place yourself
        </button>
      )}

      {confirm && (
        <BottomSheet title={`Go with ${confirm.location}?`} subtitle="It becomes the plan's place and everyone hears." onClose={() => setConfirm(null)}>
          <div className="space-y-2 pt-1">
            <button
              type="button"
              className="sq-btn sq-btn--confirm"
              disabled={pending}
              onClick={() => run(() => pickPlace(plan.plan_id, confirm.suggestion_id), () => setConfirm(null))}
            >
              Go with {confirm.location}
            </button>
            <button type="button" className="sq-btn sq-btn--secondary" onClick={() => setConfirm(null)}>
              Not yet
            </button>
          </div>
        </BottomSheet>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the poll

function Poll({ plan, me, pending, run }: { plan: PlanDetail; me: string; pending: boolean; run: Run }) {
  // My vote shows at once; the server's counts replace it on the next render from the server
  const [picked, setPicked] = useState<{ id: number; base: PlaceSuggestion[] } | null>(null);
  const [ending, setEnding] = useState(false);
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

  const choose = (o: Option) => {
    if (o.voters.includes(me) || pending) return;
    setPicked({ id: o.suggestion_id, base: plan.suggestions });
    run(async () => {
      const res = await vote(o.suggestion_id);
      if (!res.ok) setPicked(null);
      return res;
    });
  };

  return (
    <section className="space-y-3" aria-labelledby="place-poll" data-tour="place">
      <div>
        <h3 id="place-poll" className="sq-card-title">
          {options.length === 2 ? "This or that?" : "Where should we go?"}
        </h3>
        <p className="sq-muted">
          Tap your pick{options.length > 2 ? ", swipe to see the others" : ""}. You can change it until the poll ends. {voted} of {total}{" "}
          voted.
        </p>
      </div>

      <Cards options={options} me={me} people={peopleOf(plan)} inPoll onTap={choose} />

      <p className="sq-muted">
        The poll ends when everyone voted{plan.isHost ? " or when you end it" : ""}. The most votes wins.
      </p>
      {plan.isHost && (
        <button type="button" className="sq-btn sq-btn--secondary" disabled={pending} onClick={() => setEnding(true)}>
          End poll
        </button>
      )}
      {ending && (
        <BottomSheet title="End the poll now?" subtitle="The most votes wins. On a tie, you pick." onClose={() => setEnding(false)}>
          <div className="space-y-2 pt-1">
            <button
              type="button"
              className="sq-btn sq-btn--primary"
              disabled={pending}
              onClick={() => run(() => endPoll(plan.plan_id), () => setEnding(false))}
            >
              End poll
            </button>
            <button type="button" className="sq-btn sq-btn--secondary" onClick={() => setEnding(false)}>
              Keep voting
            </button>
          </div>
        </BottomSheet>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- a tie

function Tie({ plan, pending, run }: { plan: PlanDetail; pending: boolean; run: Run }) {
  const top = Math.max(0, ...plan.suggestions.map((s) => s.voters.length));
  const tied = plan.suggestions.filter((s) => s.voters.length === top);
  return (
    <section className="space-y-3" aria-labelledby="place-tie" data-tour="place">
      <div>
        <h3 id="place-tie" className="sq-card-title">It&apos;s a tie!</h3>
        <p className="sq-muted">
          {plan.isHost
            ? "The poll is over. You pick between the tied places."
            : `The poll is over. ${shortName(plan.host)} picks between the tied places.`}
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
