-- Squadle: migration 0014 for the cloud project, in one transaction.
-- Paste into Supabase → SQL Editor and run once.
begin;

-- ==== 20261211000014_tour_offer.sql
-- =====================================================================
-- Squadle — the "Take the tour" card (DECISIONS "Product tour")
--   People who joined through a plan link get the main tour offered on a
--   card: right after their plan tour, and once more on their next visit.
--   Then never again (Replay tour on the profile stays). Saved on the
--   person's own row, so it's the same on every device.
--   Only the person can set them, and only they can read them (my_profile()).
-- =====================================================================

alter table public.users
  add column tour_offer_count smallint not null default 0
    constraint users_tour_offer_count_range check (tour_offer_count between 0 and 2),
  add column tour_offer_seen_at timestamptz;

comment on column public.users.tour_offer_count is
  'How many visits showed this person the "Take the tour" card (0-2; 2: never again, also set when they take the tour). Readable only through my_profile().';
comment on column public.users.tour_offer_seen_at is
  'When the "Take the tour" card was last shown to this person (a later visit may show it once more). Readable only through my_profile().';

-- Each person updates their own row only (users_update_self); no select grant, my_profile() returns it.
grant update (tour_offer_count, tour_offer_seen_at) on public.users to authenticated;

-- My own profile, now with the card's state
drop function public.my_profile();
create function public.my_profile()
returns table (user_id uuid, first_name text, last_name text, email text, phone text,
               avatar_url text, created_at timestamptz,
               main_tour_completed_at timestamptz, plan_tour_completed_at timestamptz,
               tour_offer_count smallint, tour_offer_seen_at timestamptz)
language sql stable security definer set search_path = public, private as $$
  select user_id, first_name, last_name, email, phone, avatar_url, created_at,
         main_tour_completed_at, plan_tour_completed_at,
         tour_offer_count, tour_offer_seen_at
  from users where user_id = auth.uid();
$$;
revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

insert into supabase_migrations.schema_migrations (version, name) values ('20261211000014', 'tour_offer') on conflict do nothing;

commit;
