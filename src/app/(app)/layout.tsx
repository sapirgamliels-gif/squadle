import { BottomNav } from "@/components/bottom-nav";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Second line of defense beyond the proxy: no content without a signed-in user
  await requireUser();

  return (
    <>
      <main className="mx-auto w-full max-w-md px-5 pb-32 pt-6">{children}</main>
      <BottomNav />
    </>
  );
}
