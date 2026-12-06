import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { signPaths } from "@/lib/album";
import { dayLabel, hasStarted, hhmm, nowIL, todayIL } from "@/lib/calendar";

type Row = {
  plan: { plan_id: number; title: string; plan_date: string; start_time: string | null; location: string | null };
};

/**
 * SPEC 3.4 / DSD: history: plans I went to (confirmed) that have started, not cancelled.
 * Newest first, each with its album's cover and size.
 */
export default async function HistoryPage() {
  const { supabase, user } = await requireUser();
  const today = todayIL();

  const { data } = await supabase
    .from("plan_participants")
    .select("plan:plans!inner(plan_id, title, plan_date, start_time, location)")
    .eq("user_id", user.id)
    .eq("status", "confirmed")
    .eq("plan.status", "active")
    .not("plan.plan_date", "is", null)
    .lte("plan.plan_date", today)
    .returns<Row[]>();

  // DECISIONS: a plan joins Memories when it starts (its album opens then)
  const now = nowIL();
  const plans = (data ?? [])
    .map((r) => r.plan)
    .filter((p) => hasStarted(p.plan_date, p.start_time, now))
    .sort((a, b) => b.plan_date.localeCompare(a.plan_date) || (b.start_time ?? "").localeCompare(a.start_time ?? ""));

  // Photo counts and the newest photo of each album, as its cover
  const ids = plans.map((p) => p.plan_id);
  const { data: photos } = ids.length
    ? await supabase
        .from("plan_photos")
        .select("plan_id, file_url")
        .in("plan_id", ids)
        .order("uploaded_at", { ascending: false })
    : { data: [] as { plan_id: number; file_url: string }[] };
  const count = new Map<number, number>();
  const cover = new Map<number, string>();
  for (const p of photos ?? []) {
    count.set(p.plan_id, (count.get(p.plan_id) ?? 0) + 1);
    if (!cover.has(p.plan_id)) cover.set(p.plan_id, p.file_url);
  }
  const urls = await signPaths(supabase, [...cover.values()]);

  return (
    <div>
      <PageHeader title="Memories" subtitle="Plans you went to, with their albums" />
      {plans.length === 0 ? (
        <p className="sq-card text-muted">
          Nothing here yet. After a plan you went to, it shows up here with its album.{" "}
          <Link href="/homepage" className="font-semibold text-blue hover:underline">
            Make a plan
          </Link>
        </p>
      ) : (
        <ul className="space-y-3">
          {plans.map((p) => {
            const n = count.get(p.plan_id) ?? 0;
            const src = cover.has(p.plan_id) ? urls.get(cover.get(p.plan_id)!) : undefined;
            return (
              <li key={p.plan_id}>
                <Link href={`/album/${p.plan_id}`} className="sq-card flex items-center gap-4 !p-3 transition hover:brightness-[0.98]">
                  <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-lavender">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" className="size-full object-cover" />
                    ) : (
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-violet">
                        <path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
                      </svg>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-bold">{p.title}</span>
                    <span className="sq-muted block truncate">
                      {p.plan_date === today ? "Today" : dayLabel(p.plan_date)}
                      {p.start_time && ` · ${hhmm(p.start_time)}`}
                      {p.location && ` · ${p.location}`}
                    </span>
                    <span className="sq-muted block font-semibold">
                      {n === 0 ? "No photos yet" : n === 1 ? "1 photo" : `${n} photos`}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-muted">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
