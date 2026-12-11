import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL, isSupabaseConfigured } from "./env";

// Pages for logged-out people only (logged-in people go to the calendar)
const GUEST_ONLY = ["/login", "/register", "/forgot-password"];
// Open to everyone: the email-link landing route, invitation links (/i/<token>), and the ERD page (only the
// database's design, no one's data)
const OPEN = ["/auth", "/i", "/erd"];

const matches = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));

/** Refreshes the session token on every request and sends guests to the login screen */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Missing settings: explain what's missing instead of crashing
  if (!isSupabaseConfigured) {
    if (request.nextUrl.pathname === "/setup") return response;
    const url = request.nextUrl.clone();
    url.pathname = "/setup";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Important: no code between creating the client and this call
  const { data } = await supabase.auth.getClaims();
  const isLoggedIn = Boolean(data?.claims);
  // Redirects keep any refreshed session cookies
  const redirectTo = (url: URL) => {
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => res.cookies.set(cookie));
    return res;
  };
  const path = request.nextUrl.pathname;

  // "/" → the calendar, or the login page for guests (SPEC 2.1)
  if (path === "/") {
    const url = request.nextUrl.clone();
    url.pathname = isLoggedIn ? "/homepage" : "/login";
    url.search = "";
    return redirectTo(url);
  }
  // Old address of the registration page
  if (path === "/signup") {
    const url = request.nextUrl.clone();
    url.pathname = "/register";
    return redirectTo(url);
  }

  if (!isLoggedIn && !matches(path, GUEST_ONLY) && !matches(path, OPEN)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = path === "/homepage" ? "" : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return redirectTo(url);
  }
  if (isLoggedIn && matches(path, GUEST_ONLY)) {
    const next = request.nextUrl.searchParams.get("next") ?? "/homepage";
    const url = request.nextUrl.clone();
    const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/homepage";
    const [pathname, search = ""] = safe.split("?");
    url.pathname = pathname;
    url.search = search ? `?${search}` : "";
    return redirectTo(url);
  }
  return response;
}
