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

  // my_profile() also returns my own email and phone, which others can't read
  const { data: profile } = await supabase.rpc("my_profile").single<UserProfile>();
  if (!profile) redirect("/login");

  return { supabase, user: data.user, profile };
});
