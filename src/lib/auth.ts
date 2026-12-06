import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/lib/types";

/** The signed-in user and their profile. Redirects to login when there is no session */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  // getClaims() checks the session token's signature locally (the project signs with ES256),
  // so it costs no trip to Supabase Auth, unlike getUser(). Supabase Auth stays the source of truth:
  // an expired or forged token fails here, and RLS checks the same token on every query.
  const { data, error } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (error || !id) redirect("/login");

  // my_profile() also returns my own email and phone, which others can't read
  const { data: profile } = await supabase.rpc("my_profile").single<UserProfile>();
  if (!profile) redirect("/login");

  return { supabase, user: { id }, profile };
});
