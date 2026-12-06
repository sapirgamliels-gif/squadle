import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["recovery", "signup", "email", "email_change", "invite", "magiclink"];

/**
 * Back from an email link (e.g. "reset your password"): the email template links here with
 * the token's hash (supabase/email/reset-password.html). Verifying the hash logs you in,
 * then you go on to `next`. Unlike the code flow (/auth/callback), this works when the email
 * is opened on another phone or browser than the one that asked for it. A `code` (Supabase's
 * default template) is accepted too, so resets keep working before the template is changed.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextParam = searchParams.get("next") ?? "/homepage";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/homepage";

  const supabase = await createClient();
  if (tokenHash && type && TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  // Supabase's default template sends a code instead (same browser only): still accepted
  const code = searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  return NextResponse.redirect(`${origin}/login?error=auth`);
}
