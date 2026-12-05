"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import { markAllRead, unreadCount } from "@/app/(app)/notification-actions";
import { respondToRequest } from "@/app/(app)/profile/friend-actions";
import { answerInvite } from "@/app/(app)/homepage/plan-actions";
import { fullName } from "@/lib/format";
import type { NotificationItem } from "@/lib/notifications";

/** The bell in the header and the notifications panel it opens over the current page (DECISIONS) */
export function NotificationBell({ items, unread }: { items: NotificationItem[]; unread: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Which notifications were unread when the panel opened (they stay highlighted while it's open)
  const [newIds, setNewIds] = useState<Set<number>>(new Set());

  // Keep the badge fresh: check the unread count every 30 seconds while the page is visible
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const n = await unreadCount().catch(() => unread);
      if (n !== unread) router.refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [router, unread]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setNewIds(new Set(items.filter((i) => !i.read).map((i) => i.notification_id)));
          setOpen(true);
          if (unread > 0) markAllRead().then(() => router.refresh());
        }}
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        className="relative flex size-9 shrink-0 items-center justify-center rounded-full text-white md:size-10 hover:bg-white/10"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-pink px-1 text-[12px] font-bold text-white ring-2 ring-[#1F2A4D]">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <Overlay title="Notifications" onClose={close}>
          {items.length === 0 ? (
            <p className="sq-muted py-6 text-center">Nothing yet. Friend requests, invites and plan updates show up here.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((n) => (
                <NotificationRow key={n.notification_id} n={n} isNew={newIds.has(n.notification_id)} onNavigate={close} />
              ))}
            </ul>
          )}
        </Overlay>
      )}
    </>
  );
}

function text(n: NotificationItem) {
  const who = n.actor ? fullName(n.actor) : "Someone";
  const plan = n.plan ? `"${n.plan.title}"` : "a plan";
  switch (n.type) {
    case "friend_request":
      return `${who} sent you a friend request`;
    case "friend_accepted":
      return `${who} accepted your friend request`;
    case "plan_invite":
      return `${who} invited you to ${plan}`;
    case "join_request":
      return `${who} asked to join ${plan}`;
    case "join_approved":
      return `${who} let you join ${plan}`;
    case "join_rejected":
      return `${who} didn't accept your request to join ${plan}`;
    case "plan_cancelled":
      return `${who} cancelled ${plan}`;
    case "plan_updated":
      return `${who} changed the date, time or place of ${plan}`;
    case "participant_left":
      return `${who} left ${plan}`;
  }
}

/** "now", "5m", "3h", "2d", then the date */
function ago(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h`;
  if (mins < 7 * 24 * 60) return `${Math.floor(mins / 1440)}d`;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Jerusalem" }).format(new Date(iso));
}

function NotificationRow({ n, isNew, onNavigate }: { n: NotificationItem; isNew: boolean; onNavigate: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const href = n.friendship ? "/profile" : n.plan ? `/homepage?plan=${n.plan.plan_id}` : null;

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "That didn't go through");
      router.refresh();
    });

  // Answer right here: a friend request that's still waiting, or an invite to an active plan
  const canAnswerFriend = n.type === "friend_request" && n.friendship?.status === "pending";
  const canAnswerInvite = n.type === "plan_invite" && n.my_plan_status === "invited" && n.plan?.status === "active";

  const body = (
    <span className="flex items-start gap-3">
      {n.actor ? <Avatar user={n.actor} size={40} /> : <span className="size-10 shrink-0 rounded-full bg-lavender" />}
      <span className="min-w-0 flex-1">
        <span className="block leading-snug">{text(n)}</span>
        <span className="sq-muted text-[13px]">{ago(n.created_at)}</span>
      </span>
      {isNew && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-pink" aria-label="New" />}
    </span>
  );

  return (
    <li className={`rounded-2xl p-3 ${isNew ? "bg-white" : "bg-white/60"}`}>
      {href ? (
        <Link href={href} scroll={false} onClick={onNavigate} className="block">
          {body}
        </Link>
      ) : (
        body
      )}
      {(canAnswerFriend || canAnswerInvite) && (
        <div className="mt-2 flex gap-2 pl-[52px]">
          <button
            type="button"
            className="sq-btn sq-btn--sm sq-btn--confirm"
            disabled={pending}
            onClick={() =>
              act(() => (canAnswerFriend ? respondToRequest(n.friendship!.friendship_id, true) : answerInvite(n.plan_id!, true)))
            }
          >
            {canAnswerFriend ? "Accept" : "I'm in"}
          </button>
          <button
            type="button"
            className="sq-btn sq-btn--sm sq-btn--ghost"
            disabled={pending}
            onClick={() =>
              act(() => (canAnswerFriend ? respondToRequest(n.friendship!.friendship_id, false) : answerInvite(n.plan_id!, false)))
            }
          >
            {canAnswerFriend ? "Decline" : "Can't make it"}
          </button>
        </div>
      )}
      {error && <p className="sq-muted mt-1 pl-[52px]">{error}</p>}
    </li>
  );
}
