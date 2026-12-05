import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { HeaderLogo } from "@/components/logo";
import { requireUser } from "@/lib/auth";
import { getNotifications } from "@/lib/notifications";
import { NotificationBell } from "@/components/notification-bell";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Second line of defense beyond the proxy: no content without a signed-in user
  const { supabase, user, profile } = await requireUser();
  const { items, unread } = await getNotifications(supabase, user.id);

  return (
    <>
      {/* Full-width Navy bar, stuck to the top while scrolling */}
      <header className="sticky top-0 z-30 bg-[#1F2A4D] pt-[env(safe-area-inset-top)] shadow-[0_2px_12px_rgba(31,42,77,0.25)]">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5 py-3 md:max-w-3xl">
          <Link href="/homepage" aria-label="Squadle: go to your calendar" className="min-w-0">
            <HeaderLogo />
          </Link>
          <div className="flex shrink-0 items-center gap-1 md:gap-2">
            <NotificationBell items={items} unread={unread} me={user.id} />
            <Link href="/profile" aria-label="Your profile" className="shrink-0 rounded-full ring-2 ring-white">
              <Avatar user={profile} size={40} />
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md px-5 pb-16 pt-6 md:max-w-3xl">{children}</main>
    </>
  );
}
