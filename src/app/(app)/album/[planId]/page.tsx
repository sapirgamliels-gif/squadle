import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { requireUser } from "@/lib/auth";
import { albumState, getAlbum } from "@/lib/album";
import { albumOpensLabel, dayLabel, hhmm } from "@/lib/calendar";
import { getPlanDetail } from "@/lib/plans";
import { AlbumView } from "./album-view";

/** SPEC 3.4: a plan's shared album: photos and notes, for confirmed participants only */
export default async function AlbumPage({ params }: PageProps<"/album/[planId]">) {
  const { planId: raw } = await params;
  if (!/^\d{1,18}$/.test(raw)) notFound();
  const planId = Number(raw);

  const { supabase, user } = await requireUser();
  const plan = await getPlanDetail(supabase, planId, user.id);
  if (!plan) notFound();

  const state = albumState(plan);
  const member = plan.myStatus === "confirmed";
  const album = member && state === "open" ? await getAlbum(supabase, planId, user.id, plan.isHost) : null;

  return (
    <div className="space-y-6">
      <header>
        <Link href={`/homepage?plan=${planId}`} className="sq-muted inline-flex items-center gap-1 font-semibold hover:underline">
          <span aria-hidden="true">←</span> The plan
        </Link>
        <h1 className="sq-title mt-2">{plan.title}</h1>
        <p className="mt-1 font-semibold text-muted">
          {[plan.plan_date && dayLabel(plan.plan_date), plan.start_time && hhmm(plan.start_time), plan.location]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Who went">
          {plan.confirmed.map((p) => (
            <li key={p.user_id} title={`${p.first_name} ${p.last_name}`}>
              <Avatar user={p} size={32} />
            </li>
          ))}
        </ul>
      </header>

      {!member ? (
        <Notice>Only people who are going can see this album.</Notice>
      ) : state === "cancelled" ? (
        <Notice>This plan was cancelled, so it has no album.</Notice>
      ) : state === "no-date" ? (
        <Notice>The album opens once the plan has a date.</Notice>
      ) : state === "not-yet" ? (
        <Notice>
          The album opens when the plan starts: {albumOpensLabel(plan.plan_date!, plan.start_time)}. Come back then to add
          photos and notes.
        </Notice>
      ) : (
        <AlbumView planId={planId} me={user.id} photos={album!.photos} notes={album!.notes} />
      )}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="sq-card font-semibold text-muted">{children}</p>;
}
