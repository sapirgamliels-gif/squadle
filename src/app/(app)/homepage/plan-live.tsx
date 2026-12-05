"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * DECISIONS "Real-time": while a plan is open, new availability marks, place suggestions,
 * votes and changes to the plan or its people appear without refreshing (Supabase Realtime).
 * Realtime only sends rows this person may read (RLS); the page then re-renders from the server.
 */
export function PlanLive({ planId }: { planId: number }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    // A burst of changes (e.g. several marks at once) → one refresh
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    };
    const byPlan = `plan_id=eq.${planId}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (stopped || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`plan-${planId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_availability", filter: byPlan }, refresh)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_location_suggestions", filter: byPlan }, refresh)
        // Votes point at a suggestion, not a plan; RLS sends only votes in plans I'm in
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "plan_location_votes" }, refresh)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "plans", filter: byPlan }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "plan_participants", filter: byPlan }, refresh)
        .subscribe();
    })();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [planId, router]);

  return null;
}
