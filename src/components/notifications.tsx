"use client";

import { useBusy } from "@/lib/use-busy";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/avatar";
import { Overlay } from "@/components/overlay";
import { markAllRead, notificationItem, unreadCount } from "@/app/(app)/notification-actions";
import { respondToRequest } from "@/app/(app)/profile/friend-actions";
import { answerInvite } from "@/app/(app)/homepage/plan-actions";
import { fullName } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { NotificationItem } from "@/lib/notifications";
import { useDemo } from "@/components/tour/tour-provider";

/**
 * Notifications (DECISIONS): live updates, the toast, and the panel over the current page.
 * The header menu shows the unread count and opens the panel with openPanel().
 */
export function Notifications(props: {
  items: NotificationItem[];
  unread: number;
  me: string;
  children: (api: { unread: number; openPanel: () => void }) => React.ReactNode;
}) {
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
            // A poll's result gets the pop-up (below) instead of a toast
            if (item && !stopped && !isPollResult(item)) setToast(item);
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

  // A poll was decided: a pop-up for everyone in the plan, until they close it (or read it in the panel)
  const dismissed = useDismissed();
  const result = demo
    ? null
    : (items.filter((n) => !n.read && isPollResult(n) && !dismissed.has(n.notification_id)).at(-1) ?? null);

  const openPanel = () => {
    // Opening the panel marks my real notifications as read: never during the demo
    if (demo) return;
    setNewIds(new Set(items.filter((i) => !i.read).map((i) => i.notification_id)));
    setOpen(true);
    if (unread > 0) markAllRead().then(() => router.refresh());
  };

  return (
    <>
      {props.children({ unread, openPanel })}

      {toast && !open && !demo && <Toast n={toast} onClose={() => setToast(null)} />}

      {result && !open && <PollResult n={result} onClose={() => dismiss(result.notification_id)} />}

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

/**
 * Something the squad decided together, announced with a pop-up:
 *  - the place: the poll picked it (no actor), or the host picked on a tie
 *  - the date and time: the host picked them from "Find a time"
 */
const decidedKind = (n: NotificationItem): "place" | "time" | null => {
  if (!n.plan || n.plan.status !== "active") return null;
  if (n.type === "location_decided" && n.plan.place_poll && n.plan.location) return "place";
  if (n.type === "plan_updated" && n.plan.time_poll && n.plan.plan_date) return "time";
  return null;
};
const isPollResult = (n: NotificationItem) => decidedKind(n) !== null;

// Poll results I've closed, kept on this device (the notification itself stays in the panel)
const DISMISSED_KEY = "sq-poll-results-seen";
const DISMISSED_EVENT = "sq-poll-results-seen";
const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY) ?? "";
  } catch {
    return "";
  }
};
const subscribeDismissed = (cb: () => void) => {
  window.addEventListener(DISMISSED_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(DISMISSED_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
function useDismissed() {
  const raw = useSyncExternalStore(subscribeDismissed, readDismissed, () => "");
  return new Set(raw.split(",").filter(Boolean).map(Number));
}
function dismiss(id: number) {
  const ids = [...new Set([...readDismissed().split(",").filter(Boolean), String(id)])].slice(-50);
  try {
    localStorage.setItem(DISMISSED_KEY, ids.join(","));
  } catch {}
  window.dispatchEvent(new Event(DISMISSED_EVENT));
}

const longDay = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
/** "Saturday 19 Dec, 20:00" (or just the day) */
const when = (plan: NonNullable<NotificationItem["plan"]>) =>
  plan.plan_date ? longDay(plan.plan_date) + (plan.start_time ? `, ${plan.start_time.slice(0, 5)}` : "") : null;

/** What was decided, big, and the rest of the plan under it */
function resultText(n: NotificationItem) {
  const plan = n.plan!;
  if (decidedKind(n) === "time")
    return { main: when(plan)!, rest: [plan.title, plan.location && `at ${plan.location}`].filter(Boolean).join(" · ") };
  return { main: `We're going to ${plan.location}`, rest: [plan.title, when(plan)].filter(Boolean).join(" · ") };
}

const CONFETTI = ["#F7457A", "#FF8A1F", "#2F6BFF", "#12B886", "#7B5CFF"];

/** What the squad decided (the place, or the date and time), announced in the middle of the screen */
function PollResult({ n, onClose }: { n: NotificationItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const { main, rest } = resultText(n);
  // On <body>: inside the sticky header (its own stacking context) an open plan sheet would cover it
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!inBrowser) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-navy/45" onClick={onClose} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="poll-result-title"
        aria-describedby="poll-result-text"
        className="relative w-full max-w-sm overflow-hidden rounded-[28px] bg-white px-6 pt-8 pb-6 text-center text-navy shadow-[0_16px_50px_rgba(29,43,83,0.35)] motion-safe:animate-[sq-pop_0.35s_cubic-bezier(0.3,1.5,0.6,1)]"
      >
        {/* A little confetti in the friend colors */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24">
          {CONFETTI.map((c, i) => (
            <span
              key={c}
              className="absolute rounded-full"
              style={{
                backgroundColor: c,
                width: i % 2 ? 10 : 14,
                height: i % 2 ? 10 : 14,
                left: `${10 + i * 19}%`,
                top: i % 2 ? 14 : 30,
                opacity: 0.9,
              }}
            />
          ))}
        </div>
        <h2 id="poll-result-title" className="relative mt-6 font-display text-[32px] leading-tight">
          It&apos;s decided! 🎉
        </h2>
        <p id="poll-result-text" className="relative mt-2 text-[19px] font-bold leading-snug text-balance">
          {main}
        </p>
        <p className="sq-muted relative mt-1 font-semibold text-balance">{rest}</p>
        <button type="button" autoFocus className="sq-btn sq-btn--primary relative mt-6" onClick={onClose}>
          Yay, got it
        </button>
      </div>
    </div>,
    document.body,
  );
}
const noSubscribe = () => () => {};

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
      className="fixed top-[calc(env(safe-area-inset-top)+72px)] left-1/2 z-50 flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-2 rounded-2xl bg-white p-3 text-navy shadow-[0_8px_30px_rgba(31,42,77,0.25)] motion-safe:animate-[sq-toast_0.25s_ease-out]"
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
