"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/phone";

/** values: what the person typed, so the form isn't wiped after an error */
export type AuthState = { error?: string; notice?: string; values?: Record<string, string> } | undefined;

/** Our own database messages (sign-up checks) are already written for people */
const OWN_MESSAGES = ["There's already an account with this phone number", "Enter a valid phone number"];

/** Friendly versions of common Supabase Auth errors */
function friendly(message: string): string {
  const own = OWN_MESSAGES.find((m) => message.includes(m));
  if (own) return own;
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Those details don't match an account";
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
  return next.startsWith("/") && !next.startsWith("//") ? next : "/homepage";
}

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

/** Log in with a phone number or an email, plus the password */
export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const login = String(formData.get("login") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const values = { login };
  if (!login || !password) return { error: "Add your phone or email, and your password", values };

  let email = login;
  if (!login.includes("@")) {
    const phone = normalizePhone(login);
    if (!phone) return { error: "That phone number doesn't look right", values };
    const admin = createAdminClient();
    if (!admin) return { error: "Logging in by phone isn't set up yet. Use your email for now", values };
    const { data } = await admin.rpc("login_email_for_phone", { p_phone: phone });
    // Same answer as a wrong password, so the form can't be used to check who's signed up
    if (typeof data !== "string") return { error: "Those details don't match an account", values };
    email = data;
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: friendly(error.message), values };

  redirect(safeNext(formData.get("next")));
}

/** Register: first name, last name, email, phone and password. Email and phone are both unique. */
export async function register(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const phoneInput = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // An invitation link's token (DECISIONS): applied by the database if the phone matches
  const invite = String(formData.get("invite") ?? "");

  const next = safeNext(formData.get("next"));
  const values = { first_name: firstName, last_name: lastName, email, phone: phoneInput };
  if (!firstName) return { error: "Add your first name", values };
  if (!lastName) return { error: "Add your last name", values };
  if (!email) return { error: "Add your email", values };
  const phone = normalizePhone(phoneInput);
  if (!phone) return { error: "Enter a valid phone number, like 050-123-4567", values };
  if (password.length < 6) return { error: "Your password needs at least 6 characters", values };
  if (password !== String(formData.get("confirm_password") ?? ""))
    return { error: "The passwords don't match", values };

  const supabase = await createClient();
  const { data: taken } = await supabase.rpc("is_phone_registered", { p_phone: phone });
  if (taken) return { error: "There's already an account with this phone number", values };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Saved in raw_user_meta_data; the handle_new_auth_user trigger turns it into a USERS row
      data: { first_name: firstName, last_name: lastName, phone, ...(/^[0-9a-f]{32}$/.test(invite) ? { invite } : {}) },
      emailRedirectTo: `${await siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: friendly(error.message), values };

  // Logged straight in (email confirmation is off for the project)
  if (data.session) redirect(next);

  return { notice: `Almost there! We sent a link to ${email}. Tap it to finish signing up.` };
}

/** Forgot password: email a link that logs you in on the "choose a new password" screen */
export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Add your email", values: { email } };

  const supabase = await createClient();
  // The email template (supabase/email/reset-password.html) links to {{ .RedirectTo }} plus the
  // token's hash, so the link works on any device: /auth/confirm verifies it, then /reset-password.
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/reset-password`,
  });
  if (error && error.message.toLowerCase().includes("rate limit"))
    return { error: "Too many tries. Give it a few minutes", values: { email } };
  // Not shown to the person (the answer is the same either way), but logged for us:
  // e.g. the email provider refused to send, or SMTP isn't set up
  if (error) console.error("Password reset email failed:", error.status, error.code, error.message);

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
