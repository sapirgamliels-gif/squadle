"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { lastOwnAction } from "./plan-run";

type Row = Record<string, unknown> | undefined;

/**
 * DECISIONS "Real-time": while a plan is open, new availability marks, place suggestions,
 * votes and changes to the plan or its people appear without refreshing (Supabase Realtime).
 * Realtime only sends rows this person may read (RLS).
 *
 * Speed: my own marks, ideas and votes are already on screen (the action sent the plan back), so
 * their echo is ignored. Anything else fetches just this plan again (onPlanChanged), which re-renders
 * the whole page only if the plan moved on the calendar. Someone else changing my own place in the
 * plan (the host let me in, or invited me) re-renders the whole page.
 */
export function PlanLive({
  planId,
  me,
  onPlanChanged,
}: {
  planId: number;
  me: string;
  /** checkCalendar: re-render the whole page if the plan's date, time, place or status changed */
  onPlanChanged: (checkCalendar: boolean) => void;
}) {
  const router = useRouter();
  // The latest callback, without re-subscribing when it changes
  const planChanged = useRef(onPlanChanged);
  useEffect(() => {
    planChanged.current = onPlanChanged;
  }, [onPlanChanged]);

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wholePage = false;
    let checkCalendar = false;
    let stopped = false;
    // A burst of changes (e.g. several marks at once) → one update, the biggest one any of them needs
    const update = (need: "plan" | "calendar" | "page") => {
      wholePage ||= need === "page";
      checkCalendar ||= need === "calendar";
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (wholePage) router.refresh();
        else planChanged.current(checkCalendar);
        wholePage = checkCalendar = false;
      }, 250);
    };
    const mine = (row: Row, key: string) => row?.[key] === me;
    // My own join, leave or answer, just now (its echo still fetches the plan: cheap, and nothing is missed)
    const justActed = () => Date.now() - lastOwnAction.at < 3000;
    const byPlan = `plan_id=eq.${planId}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (stopped || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`plan-${planId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_availability", filter: byPlan }, (e) => {
          if (!mine(e.new, "user_id")) update("plan");
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_location_suggestions", filter: byPlan }, (e) => {
          if (!mine(e.new, "suggested_by")) update("plan");
        })
        // Votes point at a suggestion, not a plan; RLS sends only votes in plans I'm in
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_location_votes" }, (e) => {
          if (!mine(e.new, "user_id")) update("plan");
        })
        // Only the host edits a plan (a poll that ends on someone's vote arrives with that vote)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "plans", filter: byPlan }, (e) => {
          if (!mine(e.new, "host_id")) update("calendar");
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "plan_participants", filter: byPlan }, (e) => {
          update(mine(e.new, "user_id") && !justActed() ? "page" : "plan");
        })
        .subscribe();
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [planId, me, router]);

  return null;
}
