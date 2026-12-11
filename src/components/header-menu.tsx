"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { Notifications } from "@/components/notifications";
import { useTour } from "@/components/tour/tour-provider";
import { fullName } from "@/lib/format";
import type { NotificationItem } from "@/lib/notifications";
import type { Person } from "@/lib/types";

/**
 * The header's one button (DECISIONS "Header menu"): the menu icon with the unread count,
 * opening a small card with Profile, Notifications and (on wide screens) the ERD.
 * Closes on a tap outside it or Escape. The product tour opens it to show the demo notification.
 */
export function HeaderMenu({
  me,
  items,
  unread,
}: {
  me: Person;
  items: NotificationItem[];
  unread: number;
}) {
  const { demoMenuOpen } = useTour();
  const [userOpen, setUserOpen] = useState(false);
  const open = userOpen || demoMenuOpen;
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setUserOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setUserOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [userOpen]);

  const close = () => setUserOpen(false);

  return (
    <Notifications items={items} unread={unread} me={me.user_id}>
      {({ unread, openPanel }) => (
        <div ref={root} className="relative shrink-0">
          <button
            type="button"
            data-tour="menu"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={unread ? `Menu, ${unread} new notifications` : "Menu"}
            onClick={() => setUserOpen((v) => !v)}
            className="relative flex size-10 items-center justify-center rounded-xl hover:bg-white/10"
          >
            <MenuIcon />
            {unread > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-2 border-navy bg-white px-[3px] text-[10px] leading-none font-extrabold text-navy"
              >
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </button>

          {open && (
            <div
              role="menu"
              data-tour="menu"
              className="absolute top-full right-0 z-40 mt-2 w-60 rounded-[22px] bg-white p-2 text-navy shadow-[0_12px_40px_rgba(29,43,83,0.3)] motion-safe:animate-[sq-menu-in_0.15s_ease-out]"
            >
              <Link
                href="/profile"
                role="menuitem"
                onClick={close}
                className="flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-sky"
              >
                <Avatar user={me} size={32} />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{fullName(me)}</span>
                  <span className="sq-muted block text-[13px] leading-tight">Profile</span>
                </span>
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  openPanel();
                }}
                className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left font-semibold hover:bg-sky"
              >
                <span className="flex size-8 shrink-0 items-center justify-center" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                  </svg>
                </span>
                <span className="flex-1">Notifications</span>
                {unread > 0 && (
                  <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-pink px-1.5 text-[13px] font-bold text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </button>
              {/* The data model diagram: a desktop-sized page */}
              <Link
                href="/erd"
                role="menuitem"
                onClick={close}
                className="hidden items-center gap-3 rounded-2xl px-3 py-2.5 font-semibold hover:bg-sky lg:flex"
              >
                <span className="flex size-8 shrink-0 items-center justify-center" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="6" rx="1.5" />
                    <rect x="14" y="15" width="7" height="6" rx="1.5" />
                    <path d="M6.5 9v4a2 2 0 0 0 2 2H14" />
                  </svg>
                </span>
                ERD
              </Link>
            </div>
          )}
        </div>
      )}
    </Notifications>
  );
}

/** A rounded frame with the squad's colors: the green "everyone's free" dot is a little bigger */
export function MenuIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="3.5" y="8.5" width="33" height="23" rx="7" stroke="#FFFFFF" strokeWidth="2.4" />
      <circle cx="12" cy="16" r="2.9" fill="#F7457A" />
      <circle cx="20" cy="16" r="3.6" fill="#12B886" />
      <circle cx="28" cy="16" r="2.9" fill="#FF8A1F" />
      <circle cx="12" cy="24" r="2.9" fill="#2F6BFF" />
      <circle cx="20" cy="24" r="2.9" fill="#FFFFFF" />
      <circle cx="28" cy="24" r="2.9" fill="#7B5CFF" />
    </svg>
  );
}
