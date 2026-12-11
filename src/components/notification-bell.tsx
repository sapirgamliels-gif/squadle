"use client";

import { useBusy } from "@/lib/use-busy";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import { markAllRead, notificationItem, unreadCount } from "@/app/(app)/notification-actions";
import { respondToRequest } from "@/app/(app)/profile/friend-actions";
import { answerInvite } from "@/app/(app)/homepage/plan-actions";
import { fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { NotificationItem } from "@/lib/notifications";
import { useDemo } from "@/components/tour/tour-provider";

/** The bell in the header and the notifications panel it opens over the current page (DECISIONS) */
export function NotificationBell(props: { items: NotificationItem[]; unread: number; me: string }) {
  const { me } = props;
  const router = useRouter();
  // The product tour's demo squad: its notification instead of mine (display only, DECISIONS)
  const demo = useDemo();
  const items = demo ? demo.notifications : props.items;
  const unread = demo ? demo.notifications.filter((n) => !n.read).length : props.unread;
  const [open, setOpen] = useState(false);
  // Which notifications were unread when the panel opened (they stay highlighted while it's open)
  const [newIds, setNewIds] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState<NotificationItem | null>(null);

  // DECISIONS "Real-time": a new notification shows at once (Supabase Realtime, RLS: mine only):
  // the badge updates and a toast pops up for a few seconds
  useEffect(() => {
    const supabase = createClient();
    let stopped = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (stopped || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`notifications-${me}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${me}` },
          async (payload) => {
            const id = (payload.new as { notification_id?: number }).notification_id;
            router.refresh();
            const item = id ? await notificationItem(id).catch(() => null) : null;
            if (item && !stopped) setToast(item);
          },
        )
        .subscribe();
    })();
    return () => {
      stopped = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [me, router]);

  // Fallback if the live connection drops: check the unread count now and then
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const n = await unreadCount().catch(() => unread);
      if (n !== unread) router.refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [router, unread]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        data-tour="bell"
        onClick={() => {
          // Opening the panel marks my real notifications as read: never during the demo
          if (demo) return;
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

      {toast && !open && !demo && <Toast n={toast} onClose={() => setToast(null)} />}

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
    case "availability_marked":
      return `${who} marked availability for ${plan}`;
    case "location_suggested":
      return `${who} suggested a place for ${plan}`;
    case "location_poll":
      return `${who} wants your vote on where to go for ${plan}`;
    case "location_decided":
      return n.actor
        ? `${who} picked ${n.plan?.location ?? "the place"} for ${plan}`
        : `The poll is over: ${n.plan?.location ?? "the place is set"} for ${plan}`;
    case "location_tie":
      return `It's a tie! Pick the place for ${plan}`;
  }
}

const hrefOf = (n: NotificationItem) =>
  n.friendship ? "/profile" : n.plan ? `/homepage?plan=${n.plan.plan_id}` : null;

/** A new notification, shown briefly under the header */
function Toast({ n, onClose }: { n: NotificationItem; onClose: () => void }) {
  const href = hrefOf(n);
  const body = (
    <span className="flex items-center gap-3">
      {n.actor ? (
        <Avatar user={n.actor} size={36} />
      ) : (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-lavender text-[18px]" aria-hidden="true">
          🗳️
        </span>
      )}
      <span className="min-w-0 flex-1 leading-snug font-semibold">{text(n)}</span>
    </span>
  );
  return (
    <div
      role="status"
      className="fixed top-[calc(env(safe-area-inset-top)+84px)] left-1/2 z-50 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-2 rounded-2xl bg-white p-3 text-navy shadow-[0_8px_30px_rgba(31,42,77,0.25)] motion-safe:animate-[sq-toast_0.25s_ease-out]"
    >
      {href ? (
        <Link href={href} scroll={false} onClick={onClose} className="min-w-0 flex-1">
          {body}
        </Link>
      ) : (
        <div className="min-w-0 flex-1">{body}</div>
      )}
      <button type="button" aria-label="Dismiss" onClick={onClose} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sky">
        ×
      </button>
    </div>
  );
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
  const href = hrefOf(n);

  const busy = useBusy();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    const done = busy.begin();
    start(async () => {
      try {
        const res = await fn();
        if (!res.ok) setError(res.error ?? "That didn't go through");
        router.refresh();
      } finally {
        done();
      }
    });
  };

  // Answer right here: a friend request that's still waiting, or an invite to an active plan
  const canAnswerFriend = n.type === "friend_request" && n.friendship?.status === "pending";
  const canAnswerInvite = n.type === "plan_invite" && n.my_plan_status === "invited" && n.plan?.status === "active";

  const body = (
    <span className="flex items-start gap-3">
      {n.actor ? (
        <Avatar user={n.actor} size={40} />
      ) : (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lavender text-[20px]" aria-hidden="true">
          🗳️
        </span>
      )}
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
        <div className="mt-2 flex gap-2 pl-[52px]" onClickCapture={busy.capture}>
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
