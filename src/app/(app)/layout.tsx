import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { TAGLINE, Wordmark } from "@/components/logo";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Second line of defense beyond the proxy: no content without a signed-in user
  const { profile } = await requireUser();

  return (
    <>
      {/* Full-width Navy bar, stuck to the top while scrolling */}
      <header className="sticky top-0 z-30 bg-[#1F2A4D] pt-[env(safe-area-inset-top)] shadow-[0_2px_12px_rgba(31,42,77,0.25)]">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-4 px-5 py-3 md:max-w-3xl">
          <Link href="/homepage" aria-label="Squadle: go to your calendar" className="flex min-w-0 flex-col items-start">
            <Wordmark width={116} className="md:w-[136px] md:h-auto" />
            <span className="mt-1 whitespace-nowrap text-[12px] leading-none font-medium text-white/80 md:text-[13px]">
              {TAGLINE}
            </span>
          </Link>
          <Link href="/profile" aria-label="Your profile" className="shrink-0 rounded-full ring-2 ring-white">
            <Avatar user={profile} size={40} />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md px-5 pb-16 pt-6 md:max-w-3xl">{children}</main>
    </>
  );
}
