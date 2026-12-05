import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getMyGroups } from "@/lib/groups";
import { PageHeader } from "@/components/page-header";
import { GroupImage } from "@/components/group-image";

/** F7: my groups, with a tag on the ones that have an open plan */
export default async function GroupsPage() {
  const { supabase, user } = await requireUser();
  const groups = await getMyGroups(supabase, user.id);

  return (
    <>
      <PageHeader title="Groups" subtitle="Your squads" />

      <Link href="/groups/new" className="sq-btn sq-btn--primary mb-6">
        New group
      </Link>

      {groups.length === 0 ? (
        <div className="sq-card text-center">
          <p className="sq-card-title">No groups yet</p>
          <p className="mt-1 text-muted">Start one for the people you meet up with most, then add your friends.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {groups.map((g) => (
            <li key={g.group_id}>
              <Link href={`/groups/${g.group_id}`} className="sq-card flex items-center gap-3 hover:shadow-md">
                <GroupImage group={g} size={52} />
                <span className="min-w-0 flex-1">
                  <span className="sq-card-title block truncate">{g.name}</span>
                  <span className="sq-muted block">
                    {g.member_count} {g.member_count === 1 ? "member" : "members"}
                    {g.role === "admin" && " · You're admin"}
                  </span>
                </span>
                {g.open_plans > 0 && (
                  <span className="sq-tag sq-tag--new shrink-0">
                    {g.open_plans} open {g.open_plans === 1 ? "plan" : "plans"}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
