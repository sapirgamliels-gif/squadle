"use client";

import { useMemo, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import type { FriendColor } from "@/lib/brand";
import { DAY_PARTS, DEFAULT_START, bestSlots, formatDay, overlapMap, slotKey, type Mark, type SlotCount } from "@/lib/plans";
import { LABELS, type DayPart } from "@/lib/types";
import { closePlan, saveAvailability } from "../actions";

export type BoardMember = {
  user_id: string;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
  color: FriendColor;
};

type Mode = "mine" | "everyone";

const PART_SHORT: Record<DayPart, string> = { morning: "Morning", noon: "Afternoon", evening: "Evening" };

/**
 * F12 (my board), F13 (the overlap map and the three best slots) and F15
 * (the organizer picks a slot). One board, two views: tap your free times,
 * or see how many are free in each slot.
 */
export function PlanBoard({
  planId,
  title,
  dates,
  today,
  members,
  marks,
  myKeys,
  me,
  canEdit,
  canPick,
}: {
  planId: number;
  title: string;
  dates: string[];
  today: string;
  members: BoardMember[];
  marks: Mark[];
  myKeys: string[];
  me: string;
  canEdit: boolean;
  canPick: boolean;
}) {
  const [mode, setMode] = useState<Mode>(canEdit && myKeys.length === 0 ? "mine" : "everyone");
  const [mine, setMine] = useState(() => new Set(myKeys));
  const [selected, setSelected] = useState<string | null>(null);
  const [picking, setPicking] = useState<SlotCount | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [saving, startSaving] = useTransition();

  const saved = useMemo(() => new Set(myKeys), [myKeys]);
  const dirty = mine.size !== saved.size || [...mine].some((k) => !saved.has(k));

  const memberIds = useMemo(() => new Set(members.map((m) => m.user_id)), [members]);
  const byId = useMemo(() => new Map(members.map((m) => [m.user_id, m])), [members]);

  // The map shows my unsaved taps too, so I can see the effect before saving
  const map = useMemo(() => {
    const others = marks.filter((m) => m.user_id !== me);
    const minePending = [...mine].map((k) => {
      const [slot_date, day_part] = k.split("|") as [string, DayPart];
      return { user_id: me, slot_date, day_part };
    });
    return overlapMap(dates, [...others, ...minePending], memberIds);
  }, [marks, mine, me, dates, memberIds]);

  const best = bestSlots(map, today);
  const max = Math.max(1, ...[...map.values()].map((s) => s.free.length));
  const total = members.length;

  function toggle(key: string) {
    setMessage(null);
    setMine((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function save() {
    startSaving(async () => {
      const slots = [...mine].map((k) => {
        const [date, part] = k.split("|") as [string, DayPart];
        return { date, part };
      });
      const res = await saveAvailability(planId, slots);
      if (!res.ok) return setMessage({ text: res.error, error: true });
      setMessage({ text: res.message ?? "Saved!" });
      setMode("everyone");
    });
  }

  const selectedSlot = selected ? map.get(selected) : undefined;

  return (
    <>
      {/* F13: the three best slots, at the top */}
      <section className="mb-6">
        <h2 className="sq-section mb-2">Best times</h2>
        {best.length === 0 ? (
          <p className="sq-card text-muted">Nobody has marked yet. Be the first!</p>
        ) : (
          <ol className="space-y-2">
            {best.map((s, i) => {
              const key = slotKey(s.date, s.part);
              const everyone = s.free.length === total;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("everyone");
                      setSelected(key);
                    }}
                    className={`sq-card flex w-full cursor-pointer items-center gap-3 text-left ${
                      i === 0 ? "ring-2 ring-green" : ""
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold ${
                        i === 0 ? "bg-green text-navy" : "bg-lavender text-navy"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">
                        {formatDay(s.date)} · {PART_SHORT[s.part]}
                      </span>
                      <span className="sq-muted block">
                        {everyone ? "Everyone's free" : `${s.free.length} of ${total} free`}
                      </span>
                    </span>
                    <AvatarStack people={s.free.map((id) => byId.get(id)!).filter(Boolean)} />
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* View switch */}
      <div role="tablist" aria-label="Board view" className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-lavender p-1">
        {(canEdit ? (["mine", "everyone"] as const) : (["everyone"] as const)).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setSelected(null);
            }}
            className={`cursor-pointer rounded-full py-2 text-center text-[15px] font-bold ${
              mode === m ? "bg-white text-navy shadow-sm" : "text-muted"
            } ${canEdit ? "" : "col-span-2"}`}
          >
            {m === "mine" ? "My free times" : "Everyone"}
          </button>
        ))}
      </div>
      <p className="sq-muted mb-3">
        {mode === "mine"
          ? "Tap every slot you're free. You can change it until a time is picked."
          : "The greener, the more people are free. Tap a slot to see who."}
      </p>

      {/* The board: one row per day, three slots per row */}
      <div className="sq-card px-3 py-3">
        <div className="mb-1 grid grid-cols-[72px_1fr_1fr_1fr] gap-1.5 text-center text-[13px] font-bold text-muted">
          <span />
          {DAY_PARTS.map((p) => (
            <span key={p}>{PART_SHORT[p]}</span>
          ))}
        </div>
        <ul className="space-y-1.5">
          {dates.map((date) => {
            const past = date < today;
            return (
              <li key={date} className="grid grid-cols-[72px_1fr_1fr_1fr] items-center gap-1.5">
                <span className={`text-[14px] font-semibold ${past ? "text-muted line-through" : ""}`}>
                  {formatDay(date)}
                </span>
                {DAY_PARTS.map((part) => {
                  const key = slotKey(date, part);
                  const count = map.get(key)?.free.length ?? 0;
                  if (mode === "mine") {
                    const on = mine.has(key);
                    return (
                      <button
                        key={part}
                        type="button"
                        disabled={past || !canEdit}
                        aria-pressed={on}
                        aria-label={`${formatDay(date)} ${LABELS.dayPart[part]}`}
                        onClick={() => toggle(key)}
                        className={`h-11 cursor-pointer rounded-xl text-[15px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          on ? "bg-green text-navy" : "bg-lavender text-muted"
                        }`}
                      >
                        {on ? "✓ Free" : ""}
                      </button>
                    );
                  }
                  const ratio = count / max;
                  return (
                    <button
                      key={part}
                      type="button"
                      aria-label={`${formatDay(date)} ${LABELS.dayPart[part]}: ${count} free`}
                      onClick={() => setSelected(selected === key ? null : key)}
                      className={`h-11 cursor-pointer rounded-xl text-[15px] font-bold transition ${
                        selected === key ? "ring-2 ring-navy" : ""
                      } ${past ? "opacity-40" : ""}`}
                      style={{
                        background: count === 0 ? "var(--sq-lavender)" : `rgba(18, 184, 134, ${0.22 + 0.78 * ratio})`,
                        color: "var(--sq-navy)",
                      }}
                    >
                      {count === 0 ? "" : count}
                    </button>
                  );
                })}
              </li>
            );
          })}
        </ul>
      </div>

      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={`mt-3 rounded-2xl px-4 py-3 text-[15px] font-semibold text-navy ${
            message.error ? "bg-[#FFE4EC]" : "bg-[#D7F5EA]"
          }`}
        >
          {message.text}
        </p>
      )}

      {/* Save bar for my times */}
      {mode === "mine" && canEdit && (dirty || saving) && (
        <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-30 px-5">
          <div className="mx-auto max-w-md">
            <button type="button" className="sq-btn sq-btn--primary shadow-lg" disabled={saving} onClick={save}>
              {saving ? "Saving…" : `Save my times (${mine.size})`}
            </button>
          </div>
        </div>
      )}

      {/* Who's free in the tapped slot */}
      {mode === "everyone" && selectedSlot && !picking && (
        <Sheet onClose={() => setSelected(null)}>
          <p className="sq-muted">{selectedSlot.free.length === total ? "Everyone's free" : `${selectedSlot.free.length} of ${total} free`}</p>
          <h3 className="sq-card-title">
            {formatDay(selectedSlot.date)} · {PART_SHORT[selectedSlot.part]}
          </h3>
          <PeopleList label="Free" people={selectedSlot.free.map((id) => byId.get(id)!).filter(Boolean)} me={me} />
          <PeopleList
            label="Not marked free"
            people={members.filter((m) => !selectedSlot.free.includes(m.user_id))}
            me={me}
          />
          {canPick && selectedSlot.date >= today && (
            <button type="button" className="sq-btn sq-btn--primary mt-4" onClick={() => setPicking(selectedSlot)}>
              Pick this time
            </button>
          )}
        </Sheet>
      )}

      {picking && (
        <PickSheet
          planId={planId}
          title={title}
          slot={picking}
          onClose={() => {
            setPicking(null);
            setSelected(null);
          }}
        />
      )}
    </>
  );
}

function AvatarStack({ people }: { people: BoardMember[] }) {
  const shown = people.slice(0, 4);
  return (
    <span className="flex shrink-0 -space-x-2">
      {shown.map((p) => (
        <span key={p.user_id} className="rounded-full ring-2 ring-white">
          <Avatar user={p} size={28} color={p.color} />
        </span>
      ))}
      {people.length > shown.length && (
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-lavender text-[12px] font-bold ring-2 ring-white">
          +{people.length - shown.length}
        </span>
      )}
    </span>
  );
}

function PeopleList({ label, people, me }: { label: string; people: BoardMember[]; me: string }) {
  if (people.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="sq-label">{label}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {people.map((p) => (
          <li key={p.user_id} className="flex items-center gap-2">
            <Avatar user={p} size={28} color={p.color} />
            <span className="font-semibold">{p.user_id === me ? "You" : p.first_name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A panel that slides up above the bottom navigation */
function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-30 px-3">
      <div className="sq-card relative mx-auto max-h-[70dvh] max-w-md overflow-y-auto shadow-[0_-8px_30px_rgba(29,43,83,0.18)]">
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-lavender font-bold"
        >
          ✕
        </button>
        {children}
      </div>
    </div>
  );
}

/** F15: the organizer confirms the slot, adds a time and place, and the meetup is created */
function PickSheet({
  planId,
  title,
  slot,
  onClose,
}: {
  planId: number;
  title: string;
  slot: SlotCount;
  onClose: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <Sheet onClose={onClose}>
      <h3 className="sq-card-title pr-10">
        {formatDay(slot.date)} · {PART_SHORT[slot.part]}
      </h3>
      <p className="sq-muted">Everyone in the group gets the meetup, and the plan closes.</p>
      <form
        className="mt-4 space-y-3"
        action={(fd) =>
          start(async () => {
            const res = await closePlan(planId, {
              date: slot.date,
              time: String(fd.get("time") ?? ""),
              location: String(fd.get("location") ?? "").trim(),
              title: String(fd.get("title") ?? "").trim(),
            });
            if (!res.ok) setError(res.error);
            else onClose();
          })
        }
      >
        <label className="block">
          <span className="sq-label">Name</span>
          <input name="title" defaultValue={title} maxLength={80} className="sq-field" />
        </label>
        <div className="grid grid-cols-[1fr_1.6fr] gap-3">
          <label className="block">
            <span className="sq-label">Time</span>
            <input name="time" type="time" defaultValue={DEFAULT_START[slot.part]} className="sq-field" />
          </label>
          <label className="block">
            <span className="sq-label">
              Where <span className="font-normal text-muted">(optional)</span>
            </span>
            <input name="location" maxLength={120} placeholder="Bar, address…" className="sq-field" />
          </label>
        </div>
        {error && (
          <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold text-navy">
            {error}
          </p>
        )}
        <button type="submit" className="sq-btn sq-btn--primary" disabled={pending}>
          {pending ? "Setting it up…" : "It's on! Create the meetup"}
        </button>
      </form>
    </Sheet>
  );
}
