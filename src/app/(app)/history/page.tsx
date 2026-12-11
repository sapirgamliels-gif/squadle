import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { signPaths } from "@/lib/album";
import { addMonths, hasStarted, monthGrid, monthKey, nowIL, parseMonth, todayIL, type Ymd } from "@/lib/calendar";
import { MemoriesCalendar, type Memory } from "./memories-calendar";

type Row = {
  plan: { plan_id: number; title: string; plan_date: string; start_time: string | null; location: string | null };
};

/**
 * SPEC 3.4 / DSD: history: plans I went to (confirmed) that have started, not cancelled,
 * shown on a month calendar with a photo from each (DECISIONS "Memories").
 * Opens on the most recent month with memories; ?month=YYYY-MM moves between months.
 */
export default async function HistoryPage({ searchParams }: PageProps<"/history">) {
  const params = await searchParams;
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
    // Earliest first within a day: the first plan of a day is the one whose photo shows
    .sort((a, b) => a.plan_date.localeCompare(b.plan_date) || (a.start_time ?? "").localeCompare(b.start_time ?? ""));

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
  const latest = plans.at(-1)?.plan_date ?? today;
  const { year, month } = parseMonth(typeof params.month === "string" ? params.month : latest.slice(0, 7), today);
  const weeks = monthGrid(year, month);
  const shown = plans.filter((p) => p.plan_date >= weeks[0][0] && p.plan_date <= weeks.at(-1)![6]);
  // Signed links only for the photos on this month's page
  const urls = await signPaths(supabase, shown.flatMap((p) => (cover.has(p.plan_id) ? [cover.get(p.plan_id)!] : [])));
  const byDay: Record<Ymd, Memory[]> = {};
  for (const p of shown)
    (byDay[p.plan_date] ??= []).push({
      ...p,
      photos: count.get(p.plan_id) ?? 0,
      cover: (cover.has(p.plan_id) && urls.get(cover.get(p.plan_id)!)) || null,
    });
  const prev = addMonths(year, month, -1);
  const next = addMonths(year, month, 1);

  return (
    <div>
      <PageHeader title="Memories" />
      {plans.length === 0 ? (
        <p className="sq-card text-muted">
          Nothing here yet. After a plan you went to, it shows up here with its album.{" "}
          <Link href="/homepage" className="font-semibold text-blue hover:underline">
            Make a plan
          </Link>
        </p>
      ) : (
        <MemoriesCalendar
          year={year}
          month={month}
          weeks={weeks}
          today={today}
          prevMonth={monthKey(prev.year, prev.month)}
          nextMonth={monthKey(next.year, next.month)}
          byDay={byDay}
        />
      )}
    </div>
  );
}
