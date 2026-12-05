"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** values: what the person typed, so the form isn't wiped after an error */
export type AuthState = { error?: string; notice?: string; values?: Record<string, string> } | undefined;

/** Friendly versions of common Supabase Auth errors */
function friendly(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "That email and password don't match";
  if (m.includes("email not confirmed")) return "Check your inbox and confirm your email first";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "There's already an account with this email";
  if (m.includes("password should be at least")) return "Your password needs at least 6 characters";
  if (m.includes("rate limit")) return "Too many tries. Give it a few minutes";
  if (m.includes("invalid") && m.includes("email")) return "That email doesn't look right";
  return "Something went wrong. Try again";
}

/** Only allow redirects inside the app, to avoid an open redirect */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const values = { email };
  if (!email || !password) return { error: "Add your email and password", values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: friendly(error.message), values };

  redirect(safeNext(formData.get("next")));
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const phone = String(formData.get("phone") ?? "").trim();

  const next = safeNext(formData.get("next"));
  const values = { first_name: firstName, last_name: lastName, email, phone };
  if (!firstName) return { error: "Add your first name", values };
  if (!email) return { error: "Add your email", values };
  if (password.length < 6) return { error: "Your password needs at least 6 characters", values };
  if (password !== String(formData.get("confirm_password") ?? ""))
    return { error: "The passwords don't match", values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Saved in raw_user_meta_data; the handle_new_auth_user trigger turns it into a USERS row
      data: { first_name: firstName, last_name: lastName, phone: phone || null },
      emailRedirectTo: `${await siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: friendly(error.message), values };

  // When email confirmation is off for the project, the session comes back right away
  if (data.session) redirect(next);

  return { notice: `Almost there! We sent a link to ${email}. Tap it to finish signing up.` };
}

/** Forgot password: email a link that logs you in on the "choose a new password" screen */
export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Add your email", values: { email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/reset-password`,
  });
  if (error && error.message.toLowerCase().includes("rate limit"))
    return { error: "Too many tries. Give it a few minutes", values: { email } };

  // Same answer whether or not the email has an account, so the form can't be used to check who's signed up
  return { notice: `If ${email} has a Squadle account, a link to reset your password is on its way.` };
}

/** Choose a new password (after the reset link logged you in) */
export async function updatePassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 6) return { error: "Your password needs at least 6 characters" };
  if (password !== String(formData.get("confirm_password") ?? "")) return { error: "The passwords don't match" };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.message.toLowerCase().includes("different from the old"))
      return { error: "That's your current password. Pick a new one" };
    return { error: friendly(error.message) };
  }
  return { notice: "Your password is updated." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
