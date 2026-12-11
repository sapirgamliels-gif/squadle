"use client";

import { useState, useTransition } from "react";
import { deleteGroup, saveGroup } from "./friend-actions";
import { Avatar } from "@/components/avatar";
import { fullName, shortName } from "@/lib/format";
import { useDemo } from "@/components/tour/tour-provider";
import type { FriendGroup, FriendLink } from "@/lib/friends";

/**
 * Private Friend Groups (DECISIONS: lists only I see, of my confirmed friends).
 * Used as quick picks for who sees my free time and plans, and who I invite.
 */
export function FriendGroups({ groups, friends }: { groups: FriendGroup[]; friends: FriendLink[] }) {
  const [editing, setEditing] = useState<number | "new" | null>(null);

  return (
    <div className="space-y-3">
      {groups.length === 0 && editing !== "new" && (
        <p className="sq-muted">
          Squads like &quot;Close Friends&quot; or &quot;Work Crew&quot; make it quick to pick who sees your free time and
          plans. Only you see your squads.
        </p>
      )}
      {groups.map((g) =>
        editing === g.group_id ? (
          <GroupEditor key={g.group_id} group={g} friends={friends} onDone={() => setEditing(null)} />
        ) : (
          <button
            key={g.group_id}
            type="button"
            onClick={() => setEditing(g.group_id)}
            className="sq-card sq-card--soft flex w-full cursor-pointer items-center justify-between text-left"
          >
            <span className="min-w-0">
              <span className="sq-card-title block truncate">{g.name}</span>
              <span className="sq-muted">{memberLine(g, friends)}</span>
            </span>
            <span className="font-semibold text-blue">Edit</span>
          </button>
        ),
      )}
      {editing === "new" ? (
        <GroupEditor friends={friends} onDone={() => setEditing(null)} />
      ) : (
        <button type="button" data-tour="new-squad" className="sq-btn sq-btn--secondary" onClick={() => setEditing("new")}>
          New squad
        </button>
      )}
    </div>
  );
}

function memberLine(g: FriendGroup, friends: FriendLink[]) {
  const names = friends.filter((f) => g.member_ids.includes(f.person.user_id)).map((f) => shortName(f.person));
  if (names.length === 0) return "No one yet";
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

function GroupEditor({ group, friends, onDone }: { group?: FriendGroup; friends: FriendLink[]; onDone: () => void }) {
  const [name, setName] = useState(group?.name ?? "");
  const [members, setMembers] = useState<string[]>(group?.member_ids ?? []);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  // The product tour's demo squad is shown, never saved
  const demo = useDemo();

  const toggle = (id: string) => setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return (
    <form
      className="sq-card space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (demo) return;
        start(async () => {
          const res = await saveGroup(group?.group_id ?? null, name, members);
          if (!res.ok) return setError(res.error);
          onDone();
        });
      }}
    >
      <label className="block">
        <span className="sq-label">Squad name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          required
          placeholder="Close Friends"
          className="sq-field"
        />
      </label>
      <fieldset>
        <legend className="sq-label">Who&apos;s in it</legend>
        {friends.length === 0 ? (
          <p className="sq-muted">Add friends first, then put them in squads.</p>
        ) : (
          <ul className="max-h-72 overflow-y-auto">
            {friends.map(({ person }) => (
              <li key={person.user_id}>
                <label className="flex cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={members.includes(person.user_id)}
                    onChange={() => toggle(person.user_id)}
                    className="size-5 accent-blue"
                  />
                  <Avatar user={person} size={32} />
                  <span className="font-semibold">{fullName(person)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="rounded-2xl bg-[#FFE4EC] px-4 py-3 text-[15px] font-semibold">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className="sq-btn sq-btn--primary" disabled={pending} aria-busy={pending && !confirmDelete}>
          {pending ? "Saving…" : "Save squad"}
        </button>
        <button type="button" className="sq-btn sq-btn--ghost" onClick={onDone} disabled={pending}>
          Cancel
        </button>
      </div>
      {group &&
        (confirmDelete ? (
          <div className="flex items-center gap-3">
            <span className="sq-muted">Delete &quot;{group.name}&quot;?</span>
            <button
              type="button"
              className="sq-btn sq-btn--sm sq-btn--ghost"
              disabled={pending}
              aria-busy={pending}
              onClick={() =>
                !demo &&
                start(async () => {
                  const res = await deleteGroup(group.group_id);
                  if (!res.ok) return setError(res.error);
                  onDone();
                })
              }
            >
              Yes, delete
            </button>
            <button type="button" className="sq-muted hover:underline" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button type="button" className="sq-muted font-semibold hover:underline" onClick={() => setConfirmDelete(true)}>
            Delete squad
          </button>
        ))}
    </form>
  );
}
