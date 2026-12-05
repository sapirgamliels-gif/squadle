"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** values: מה שהמשתמש הקליד, כדי שהטופס לא יתרוקן אחרי שגיאה */
export type AuthState = { error?: string; notice?: string; values?: Record<string, string> } | undefined;

/** תרגום שגיאות נפוצות של Supabase Auth לעברית */
function translate(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "האימייל או הסיסמה שגויים";
  if (m.includes("email not confirmed")) return "צריך לאשר את האימייל לפני ההתחברות — בדקו את תיבת הדואר";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "כבר קיים משתמש עם האימייל הזה";
  if (m.includes("password should be at least")) return "הסיסמה צריכה להכיל לפחות 6 תווים";
  if (m.includes("rate limit")) return "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות";
  if (m.includes("invalid") && m.includes("email")) return "כתובת האימייל לא תקינה";
  return "משהו השתבש. נסו שוב";
}

/** מאפשר הפניה רק לנתיב פנימי, כדי למנוע open redirect */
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
  if (!email || !password) return { error: "צריך למלא אימייל וסיסמה", values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: translate(error.message), values };

  redirect(safeNext(formData.get("next")));
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const phone = String(formData.get("phone") ?? "").trim();

  const values = { first_name: firstName, last_name: lastName, email, phone };
  if (!firstName) return { error: "צריך למלא שם פרטי", values };
  if (!email) return { error: "צריך למלא אימייל", values };
  if (password.length < 6) return { error: "הסיסמה צריכה להכיל לפחות 6 תווים", values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // נשמר ב-raw_user_meta_data, והטריגר handle_new_auth_user יוצר ממנו שורה ב-USERS
      data: { first_name: firstName, last_name: lastName, phone: phone || null },
      emailRedirectTo: `${await siteUrl()}/auth/callback`,
    },
  });
  if (error) return { error: translate(error.message), values };

  // אם אימות במייל כבוי בפרויקט, מתקבל סשן מיד
  if (data.session) redirect("/");

  return { notice: `שלחנו מייל אימות ל-${email}. לחצו על הקישור שבו כדי להשלים את ההרשמה.` };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
