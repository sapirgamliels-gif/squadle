import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getGroup, parseGroupId } from "@/lib/groups";
import { addDays, todayIL } from "@/lib/plans";
import { PageHeader } from "@/components/page-header";
import { createPlan } from "@/app/(app)/plans/actions";
import { PlanForm } from "./plan-form";

/** F11: any group member opens a plan */
export default async function NewPlanPage({ params }: PageProps<"/groups/[groupId]/plans/new">) {
  const groupId = parseGroupId((await params).groupId);
  if (!groupId) notFound();
  const { supabase } = await requireUser();
  const data = await getGroup(supabase, groupId);
  if (!data) notFound();

  const today = todayIL();
  return (
    <>
      <Link href={`/groups/${groupId}`} className="sq-muted mb-3 inline-block font-semibold hover:underline">
        ← {data.group.name}
      </Link>
      <PageHeader title="New plan" subtitle="Everyone marks when they're free, and you'll see when most can make it." />
      <section className="sq-card">
        <PlanForm
          action={createPlan.bind(null, groupId)}
          today={today}
          maxEnd={addDays(today, 30 + 365)}
          defaults={{ start: addDays(today, 1), end: addDays(today, 7) }}
        />
      </section>
    </>
  );
}
