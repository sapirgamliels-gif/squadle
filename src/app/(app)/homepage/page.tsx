import { requireUser } from "@/lib/auth";

// The month calendar comes in build step 4
export default async function HomePage() {
  const { profile } = await requireUser();
  return (
    <>
      <h1 className="sq-title mb-4">Hey {profile.first_name}!</h1>
      <p className="sq-card text-muted">Your calendar will be here.</p>
    </>
  );
}
