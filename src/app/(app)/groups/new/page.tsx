import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { GroupForm } from "../group-form";
import { createGroup } from "../actions";

/** F7: start a group. You become its admin and can add friends next. */
export default function NewGroupPage() {
  return (
    <>
      <Link href="/groups" className="sq-muted mb-3 inline-block font-semibold hover:underline">
        ← Groups
      </Link>
      <PageHeader title="New group" subtitle="You'll be the admin. Add friends right after." />
      <section className="sq-card">
        <GroupForm action={createGroup} submitLabel="Create group" pendingText="Creating…" />
      </section>
    </>
  );
}
