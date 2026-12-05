-- =====================================================================
-- Squadle — log in with a phone number (DECISIONS.md: phone OR email + password)
-- Supabase signs people in by email, so the server looks up the email that
-- belongs to a phone number first. Only the server's service role may call
-- this: the mapping from phone to email is never exposed to the browser.
-- =====================================================================

create or replace function public.login_email_for_phone(p_phone text)
returns text language sql stable security definer set search_path = public, private as $$
  select email from users where phone = private.normalize_phone(p_phone);
$$;

revoke execute on function public.login_email_for_phone(text) from public, anon, authenticated;
grant execute on function public.login_email_for_phone(text) to service_role;
