import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/coming-soon";

export default async function HomePage() {
  const { profile } = await requireUser();
  return (
    <>
      <header className="mb-5">
        <p className="text-muted">שלום,</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{profile.first_name} 👋</h1>
      </header>
      <section className="space-y-3">
        <h2 className="font-bold">מחכה לסימון שלך</h2>
        <ComingSoon stage={4} features="F11–F15" text="כאן יופיעו תיאומים פתוחים שמחכים שתסמנו זמינות." />
        <h2 className="pt-2 font-bold">בקשות ממתינות</h2>
        <ComingSoon stage={2} features="F3–F6" text="בקשות חברות ובקשות לחלונות פנויים יופיעו כאן לאישור מהיר." />
      </section>
    </>
  );
}
