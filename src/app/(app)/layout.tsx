import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/logo";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Second line of defense beyond the proxy: no content without a signed-in user
  const { profile } = await requireUser();

  return (
    <>
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-5 pt-5 md:max-w-3xl">
        <Link href="/homepage" aria-label="Calendar">
          <Logo variant="wordmark" width={120} />
        </Link>
        <Link href="/profile" aria-label="Your profile" className="rounded-full ring-2 ring-white">
          <Avatar user={profile} size={40} />
        </Link>
      </header>
      <main className="mx-auto w-full max-w-md px-5 pb-16 pt-6 md:max-w-3xl">{children}</main>
    </>
  );
}
