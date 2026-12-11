"use client";

import { Avatar } from "@/components/avatar";
import { fullName } from "@/lib/format";
import type { Person, Visibility } from "@/lib/types";

export type Audience = { visibility: Visibility; groupIds: number[]; friendIds: string[] };
export type GroupOption = { group_id: number; name: string; member_ids: string[] };

/**
 * Who can see this (SPEC 3.3 / 3.2): all my friends, or chosen Friend Groups
 * and individual friends. Groups are live: whoever is in the group sees it.
 */
export function AudiencePicker({
  value,
  onChange,
  groups,
  friends,
  legend = "Who can see this",
}: {
  value: Audience;
  onChange: (a: Audience) => void;
  groups: GroupOption[];
  friends: Person[];
  legend?: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="sq-label">{legend}</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup">
        {(
          [
            ["all_friends", "All my friends"],
            ["custom", "Choose"],
          ] as const
        ).map(([v, label]) => (
          <label
            key={v}
            className={`cursor-pointer rounded-2xl px-3 py-2.5 text-center font-semibold ${
              value.visibility === v ? "bg-navy text-white" : "bg-white"
            }`}
          >
            <input
              type="radio"
              className="sr-only"
              checked={value.visibility === v}
              onChange={() => onChange({ ...value, visibility: v })}
            />
            {label}
          </label>
        ))}
      </div>

      {value.visibility === "custom" && (
        <PeoplePicker
          groups={groups}
          friends={friends}
          groupIds={value.groupIds}
          friendIds={value.friendIds}
          onChange={(groupIds, friendIds) => onChange({ ...value, groupIds, friendIds })}
        />
      )}
    </fieldset>
  );
}

const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/** Pick Friend Groups and individual friends */
export function PeoplePicker({
  groups,
  friends,
  groupIds,
  friendIds,
  onChange,
}: {
  groups: GroupOption[];
  friends: Person[];
  groupIds: number[];
  friendIds: string[];
  onChange: (groupIds: number[], friendIds: string[]) => void;
}) {
  return (
    <div className="space-y-3 rounded-2xl bg-white p-3">
      {groups.length > 0 && (
        <div>
          <p className="sq-muted mb-1.5 font-semibold">Squads</p>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => {
              const on = groupIds.includes(g.group_id);
              return (
                <button
                  key={g.group_id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(toggle(groupIds, g.group_id), friendIds)}
                  className={`rounded-full px-3.5 py-1.5 text-[15px] font-semibold ${on ? "bg-blue text-white" : "bg-lavender"}`}
                >
                  {g.name} <span className="opacity-70">· {g.member_ids.length}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div>
        <p className="sq-muted mb-1 font-semibold">Friends</p>
        {friends.length === 0 ? (
          <p className="sq-muted">Add friends on your profile first.</p>
        ) : (
          <ul className="max-h-52 overflow-y-auto">
            {friends.map((f) => (
              <li key={f.user_id}>
                <label className="flex cursor-pointer items-center gap-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={friendIds.includes(f.user_id)}
                    onChange={() => onChange(groupIds, toggle(friendIds, f.user_id))}
                    className="size-5 accent-blue"
                  />
                  <Avatar user={f} size={28} />
                  <span className="font-semibold">{fullName(f)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
