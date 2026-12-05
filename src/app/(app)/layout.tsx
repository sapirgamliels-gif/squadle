import { BottomNav } from "@/components/bottom-nav";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // שכבת הגנה שנייה מעבר ל-proxy: אין תוכן בלי משתמש מחובר
  await requireUser();

  return (
    <>
      <main className="mx-auto w-full max-w-md px-5 pb-28 pt-6">{children}</main>
      <BottomNav />
    </>
  );
}
