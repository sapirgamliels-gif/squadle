import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getGroup } from "@/lib/groups";
import { getPlan, parseId } from "@/lib/plans-data";
import { datesInRange, formatDay, formatRange, slotKey, todayIL } from "@/lib/plans";
import { friendColor } from "@/lib/brand";
import { fullName } from "@/lib/format";
import { LABELS } from "@/lib/types";
import { Avatar } from "@/components/avatar";
import { FormMessage } from "@/components/form-message";
import { PlanBoard, type BoardMember } from "./plan-board";
import { CancelPlanButton, ReminderButton } from "./plan-buttons";

/** F12–F15: a plan's page. Only members of its group can open it (RLS). */
export default async function PlanPage({ params, searchParams }: PageProps<"/plans/[planId]">) {
  const planId = parseId((await params).planId);
  if (!planId) notFound();
  const query = await searchParams;
  const { supabase, user } = await requireUser();

  const data = await getPlan(supabase, planId);
  if (!data) notFound();
  const { plan, marks, meetup } = data;
  const groupData = await getGroup(supabase, plan.group_id);
  if (!groupData) notFound();
  const { group, members } = groupData;

  const me = members.find((m) => m.person.user_id === user.id);
  const isAdmin = me?.role === "admin";
  const isOrganizer = plan.created_by === user.id;
  const isOpen = plan.status === "open";
  const today = todayIL();

  const boardMembers: BoardMember[] = members.map((m, i) => ({ ...m.person, color: friendColor(i) }));
  const organizer = members.find((m) => m.person.user_id === plan.created_by)?.person;
  const marked = new Set(marks.map((m) => m.user_id));
  const notMarked = members.filter((m) => !marked.has(m.person.user_id));
  const myKeys = marks.filter((m) => m.user_id === user.id).map((m) => slotKey(m.slot_date, m.day_part));

  return (
    <>
      <Link href={`/groups/${group.group_id}?tab=plans`} className="sq-muted mb-3 inline-block font-semibold hover:underline">
        ← {group.name}
      </Link>

      <header className="mb-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="sq-title break-words">{plan.title}</h1>
          {!isOpen && (
            <span className={`sq-tag shrink-0 ${plan.status === "closed" ? "sq-tag--free" : "sq-tag--soft"}`}>
              {plan.status === "closed" ? "Time picked" : LABELS.coordination.cancelled}
            </span>
          )}
        </div>
        <p className="mt-1 text-muted">
          {formatRange(plan.range_start, plan.range_end)}
          {plan.respond_by && isOpen && <> · Reply by {formatDay(plan.respond_by)}</>}
        </p>
        {organizer && (
          <p className="sq-muted mt-0.5">
            Started by {organizer.user_id === user.id ? "you" : fullName(organizer)} · {marked.size} of {members.length}{" "}
            marked
          </p>
        )}
      </header>

      {query.new === "1" && isOpen && (
        <div className="mb-5">
          <FormMessage notice="Plan started! Mark when you're free, then send the link to the group." />
        </div>
      )}

      {meetup && (
        <section className="sq-card sq-card--dark mb-6">
          <p className="text-[15px] text-white/80">It&apos;s on!</p>
          <h2 className="sq-card-title mt-0.5">{meetup.title}</h2>
          <p className="mt-2 text-[17px] font-bold">
            {formatDay(meetup.meeting_date)}
            {meetup.start_time && ` · ${meetup.start_time.slice(0, 5)}`}
          </p>
          {meetup.location && <p className="text-white/80">{meetup.location}</p>}
          <p className="mt-3 text-[15px] text-white/80">Everyone in the group is invited. RSVPs arrive in stage 5.</p>
        </section>
      )}

      <PlanBoard
        planId={plan.coordination_id}
        title={plan.title}
        dates={datesInRange(plan.range_start, plan.range_end)}
        today={today}
        members={boardMembers}
        marks={marks}
        myKeys={myKeys}
        me={user.id}
        canEdit={isOpen}
        canPick={isOpen && (isOrganizer || isAdmin)}
      />

      {isOpen && notMarked.length > 0 && (
        <section className="mt-8">
          <h2 className="sq-section mb-2">Haven&apos;t marked yet</h2>
          <div className="sq-card">
            <ul className="flex flex-wrap gap-x-4 gap-y-3">
              {notMarked.map((m) => (
                <li key={m.person.user_id} className="flex items-center gap-2">
                  <Avatar user={m.person} size={32} color={friendColor(members.indexOf(m))} />
                  <span className="font-semibold">{m.person.user_id === user.id ? "You" : m.person.first_name}</span>
                </li>
              ))}
            </ul>
            {(isOrganizer || isAdmin) && (
              <div className="mt-4">
                <ReminderButton
                  planId={plan.coordination_id}
                  title={plan.title}
                  names={notMarked.filter((m) => m.person.user_id !== user.id).map((m) => m.person.first_name)}
                  respondBy={plan.respond_by ? formatDay(plan.respond_by) : null}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {isOpen && (isOrganizer || isAdmin) && (
        <section className="mt-8 text-center">
          <CancelPlanButton planId={plan.coordination_id} />
        </section>
      )}
    </>
  );
}
