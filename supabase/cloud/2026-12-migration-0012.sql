-- Squadle: migration 0012 for the cloud project, in one transaction.
-- Paste into Supabase → SQL Editor and run once (applied on 2026-12-06 through the Management API).
begin;

-- ==== 20261206000012_album_start_cancelled_place.sql
-- =====================================================================
-- Squadle — fixes from the end-to-end test (DECISIONS)
--   • The album opens when the plan starts: its date and start time (Israel time),
--     or the start of its day when it has no time. Was: from midnight on the date.
--   • A cancelled plan stays visible, greyed out, to everyone who was in it when it
--     was cancelled: confirmed participants, and people who were invited or had asked
--     to join (they got the "cancelled" notification, so it opens a "cancelled" screen
--     instead of "Plan not found").
--   • When the host sets the place directly, everyone hears which place it is
--     (location_decided, which names it), not a general "plan changed".
-- =====================================================================

-- ------------------------------------------------------------- the album
-- The moment a plan starts, from its date and time read as Israel time
create or replace function private.plan_starts_at(p_date date, p_time time)
returns timestamptz language sql immutable as $$
  select (p_date + coalesce(p_time, time '00:00')) at time zone 'Asia/Jerusalem';
$$;

-- The album opens when the plan starts: an active plan with a date whose start has come
create or replace function private.album_is_open(p_plan_id bigint)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from plans
                 where plan_id = p_plan_id and status = 'active'
                   and plan_date is not null
                   and private.plan_starts_at(plan_date, start_time) <= now());
$$;

create or replace function public.guard_album_item()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare author uuid := coalesce(to_jsonb(new)->>'uploaded_by', to_jsonb(new)->>'author_id')::uuid;
begin
  if author is distinct from auth.uid() then
    raise exception 'Add things to the album as yourself';
  end if;
  if not private.is_confirmed(new.plan_id) then
    raise exception 'Only people in the plan can add to its album';
  end if;
  if not private.album_is_open(new.plan_id) then
    raise exception 'The album opens when the plan starts';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------ cancelled plans
-- Who may see a plan:
--   • the host and confirmed participants;
--   • a cancelled plan: also whoever was invited or asking to join when it was
--     cancelled (they were told; the plan shows to them as cancelled);
--   • an active plan: anyone with a participation row (invited, asking to
--     join, or who declined, was declined or left — so they can ask again);
--   • an active plan: all the host's friends, or (custom) the chosen friends
--     and the people in the chosen groups right now (live).
create or replace function private.can_see_plan(p_plan_id bigint, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (
    select 1 from plans p
    left join plan_participants pp on pp.plan_id = p.plan_id and pp.user_id = p_user
    where p.plan_id = p_plan_id
      and (p.host_id = p_user
           or pp.status = 'confirmed'
           or (p.status = 'cancelled' and pp.status in ('invited', 'requested'))
           or (p.status = 'active' and (
                 pp.status is not null
              or (p.visibility = 'all_friends' and are_friends(p.host_id, p_user))
              or (p.visibility = 'custom' and (
                    exists (select 1 from plan_visible_friends v
                            where v.plan_id = p.plan_id and v.user_id = p_user)
                 or exists (select 1 from plan_visible_groups g
                            join friend_group_members m on m.group_id = g.group_id
                            where g.plan_id = p.plan_id and m.member_id = p_user))))))
  );
$$;

-- ------------------------------------------------- the place, named
-- New date or time → everyone in the plan (plan_updated).
-- A place is set → everyone in the plan hears which (location_decided):
--   the host set it or picked a suggestion (the host is the actor, so isn't told),
--   the poll decided it (no actor: the host is told too), or the host picked on a tie.
-- The place cleared → plan_updated. A poll opens → location_poll. Cancelled → plan_cancelled.
create or replace function public.notify_plan_change()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare v_place_set boolean := new.location is distinct from old.location and new.location is not null;
        v_actor uuid := case when current_setting('squadle.internal', true) = 'on' then null else new.host_id end;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.notify(pp.user_id, new.host_id, 'plan_cancelled', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status in ('confirmed', 'invited', 'requested');
    return new;
  end if;
  if v_place_set then
    perform private.notify(m.user_id, v_actor, 'location_decided', null, new.plan_id)
       from (select new.host_id as user_id
             union
             select user_id from plan_participants
              where plan_id = new.plan_id and status in ('confirmed', 'invited')) m;
  end if;
  if new.plan_date is distinct from old.plan_date
     or new.start_time is distinct from old.start_time
     or (new.location is distinct from old.location and new.location is null) then
    perform private.notify(pp.user_id, new.host_id, 'plan_updated', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status in ('confirmed', 'invited');
  end if;
  if new.location_poll_opened_at is not null and old.location_poll_opened_at is null then
    perform private.notify(pp.user_id, new.host_id, 'location_poll', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status in ('confirmed', 'invited');
  end if;
  return new;
end;
$$;

insert into supabase_migrations.schema_migrations (version, name) values
  ('20261206000012', 'album_start_cancelled_place')
on conflict do nothing;
commit;
