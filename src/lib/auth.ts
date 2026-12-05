import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/lib/types";

/** The signed-in user and their profile. Redirects to login when there is no session */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("*")
    .eq("user_id", data.user.id)
    .single<UserProfile>();
  if (!profile) redirect("/login");

  return { supabase, user: data.user, profile };
});
