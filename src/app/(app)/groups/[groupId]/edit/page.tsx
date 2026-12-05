import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getGroup, parseGroupId } from "@/lib/groups";
import { PageHeader } from "@/components/page-header";
import { GroupForm } from "../../group-form";
import { updateGroup } from "../../actions";

/** Admins edit the group's details */
export default async function EditGroupPage({ params }: PageProps<"/groups/[groupId]/edit">) {
  const groupId = parseGroupId((await params).groupId);
  if (!groupId) notFound();
  const { supabase, user } = await requireUser();
  const data = await getGroup(supabase, groupId);
  if (!data) notFound();

  const me = data.members.find((m) => m.person.user_id === user.id);
  if (me?.role !== "admin") redirect(`/groups/${groupId}`);

  return (
    <>
      <Link href={`/groups/${groupId}`} className="sq-muted mb-3 inline-block font-semibold hover:underline">
        ← {data.group.name}
      </Link>
      <PageHeader title="Edit group" />
      <section className="sq-card">
        <GroupForm
          action={updateGroup.bind(null, groupId)}
          group={data.group}
          submitLabel="Save"
          pendingText="Saving…"
        />
      </section>
    </>
  );
}
