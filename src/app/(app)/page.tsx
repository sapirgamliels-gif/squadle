import { requireUser } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { ComingSoon } from "@/components/coming-soon";

export default async function HomePage() {
  const { profile } = await requireUser();
  return (
    <>
      <Logo width={120} className="mb-6" />
      <h1 className="sq-title mb-6">Hey {profile.first_name}!</h1>
      <section className="space-y-3">
        <h2 className="sq-section">Waiting on you</h2>
        <ComingSoon stage={4} features="F11–F15" text="Plans that need your free times will show up here." />
      </section>
      <section className="mt-8 space-y-3">
        <h2 className="sq-section">Requests</h2>
        <ComingSoon stage={2} features="F3–F6" text="Friend requests and coffee requests land here, ready for a quick yes or no." />
      </section>
    </>
  );
}
