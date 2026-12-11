-- Squadle: migration 0013 for the cloud project, in one transaction.
-- Paste into Supabase → SQL Editor and run once (applied on 2026-12-11 through the Management API).
begin;

-- ==== 20261211000013_tour_progress.sql
-- =====================================================================
-- Squadle — the first-time product tour (DECISIONS "Product tour")
--   Two dates on each person's own row, so the tour doesn't come back on
--   another device: when they finished (or skipped) the main tour, and the
--   short tour of a plan they joined through an invitation link.
--   Only the person can set them, and only they can read them (my_profile()).
-- =====================================================================

alter table public.users
  add column main_tour_completed_at timestamptz,
  add column plan_tour_completed_at timestamptz;

comment on column public.users.main_tour_completed_at is
  'When this person finished or skipped the main product tour (null: not yet). Readable only through my_profile().';
comment on column public.users.plan_tour_completed_at is
  'When this person finished or skipped the short plan tour (people who joined through a plan link). Readable only through my_profile().';

-- Each person marks their own progress (users_update_self keeps it to their own row).
-- No select grant: others can't read it; my_profile() returns it to its owner.
grant update (main_tour_completed_at, plan_tour_completed_at) on public.users to authenticated;

-- My own profile, now with my tour progress
drop function public.my_profile();
create function public.my_profile()
returns table (user_id uuid, first_name text, last_name text, email text, phone text,
               avatar_url text, created_at timestamptz,
               main_tour_completed_at timestamptz, plan_tour_completed_at timestamptz)
language sql stable security definer set search_path = public, private as $$
  select user_id, first_name, last_name, email, phone, avatar_url, created_at,
         main_tour_completed_at, plan_tour_completed_at
  from users where user_id = auth.uid();
$$;
revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

insert into supabase_migrations.schema_migrations (version, name) values ('20261211000013', 'tour_progress') on conflict do nothing;

commit;
