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
      <PageHeader title="פרופיל" subtitle={`ב-Squadle מאז ${formatDate(profile.created_at)}`} />
      <div className="card p-5">
        <ProfileForm profile={profile} />
      </div>
      <form action={signOut} className="mt-4">
        <SubmitButton className="btn-secondary" pendingText="מתנתקים…">
          התנתקות
        </SubmitButton>
      </form>
    </>
  );
}
