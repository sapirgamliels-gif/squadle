import Link from "next/link";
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
      <Link href="/friends" className="sq-card sq-card--soft mt-4 flex items-center justify-between">
        <span className="sq-card-title">Friends</span>
        <span aria-hidden="true" className="text-2xl">
          →
        </span>
      </Link>
      <form action={signOut} className="mt-4">
        <SubmitButton variant="ghost" pendingText="Logging out…">
          Log out
        </SubmitButton>
      </form>
    </>
  );
}
