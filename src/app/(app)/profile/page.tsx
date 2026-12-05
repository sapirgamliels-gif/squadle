import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { signOut } from "@/app/(auth)/actions";
import { ProfileForm } from "./profile-form";

export default async function ProfilePage() {
  const { profile } = await requireUser();

  return (
    <>
      <PageHeader title="Profile" subtitle={`In the squad since ${formatDate(profile.created_at)}`} />
      <div className="sq-card">
        <ProfileForm profile={profile} />
      </div>
      <form action={signOut} className="mt-4">
        <SubmitButton variant="ghost" pendingText="Logging out…">
          Log out
        </SubmitButton>
      </form>
    </>
  );
}
