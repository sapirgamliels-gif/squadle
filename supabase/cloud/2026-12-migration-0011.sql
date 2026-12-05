-- Squadle: migration 0011 for the cloud project, in one transaction.
-- Paste into Supabase → SQL Editor and run once.
begin;

-- ==== 20261206000011_group_poll_and_grid.sql
-- Squadle: the place poll is the group's decision, and marking free time on a grid.
--   • Two paths for the place: the host decides (sets it or picks a suggestion, no
--     poll), or sends a poll. Once the poll is out the group decides: the host votes
--     like everyone else. The poll ends when everyone in the plan has voted, or when
--     the host ends it. The most votes wins and becomes the place automatically and
--     everyone hears. On a tie the host picks between the tied places.
--   • While a poll is open or tied, suggestions can't be added or removed.
--   • Free time is painted on a week grid: paint_availability() adds or clears a
--     range and merges or splits my marks. The host still hears once per person.

-- ------------------------------------------------- notification types
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted',
  'plan_invite', 'join_request', 'join_approved', 'join_rejected',
  'plan_cancelled', 'plan_updated', 'participant_left',
  'availability_marked', 'location_suggested', 'location_poll',
  'location_decided', 'location_tie'));

-- =====================================================================
-- THE POLL
-- =====================================================================
-- When the poll ended in a tie (the host picks between the tied places).
-- Null while voting. Setting the place clears both poll columns.
-- Only set by the database (end_location_poll() or the last vote): no grant.
alter table public.plans add column location_poll_closed_at timestamptz;
alter table public.plans add constraint plans_poll_closed_after_open
  check (location_poll_closed_at is null or location_poll_opened_at is not null);

-- The places with the most votes in a plan's poll (several = a tie; no votes = all tied)
create or replace function private.location_poll_leaders(p_plan_id bigint)
returns setof text language sql stable security definer set search_path = public, private as $$
  with counts as (
    select s.location, count(v.user_id) as n
      from plan_location_suggestions s
      left join plan_location_votes v using (suggestion_id)
     where s.plan_id = p_plan_id
     group by s.suggestion_id, s.location)
  select location from counts where n = (select max(n) from counts);
$$;

-- End the poll: one leader → it becomes the place; a tie → the host picks
create or replace function private.close_location_poll(p_plan_id bigint)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_leaders text[];
begin
  select array_agg(l) into v_leaders from private.location_poll_leaders(p_plan_id) l;
  perform set_config('squadle.internal', 'on', true);
  if coalesce(array_length(v_leaders, 1), 0) = 1 then
    update plans set location = v_leaders[1] where plan_id = p_plan_id;
  else
    update plans set location_poll_closed_at = now() where plan_id = p_plan_id;
    perform private.notify(host_id, null, 'location_tie', null, plan_id) from plans where plan_id = p_plan_id;
  end if;
  perform set_config('squadle.internal', 'off', true);
end;
$$;

-- Everyone in the plan (host, confirmed, invited) has voted → the poll ends by itself
create or replace function private.close_poll_if_all_voted(p_plan_id bigint)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from plans where plan_id = p_plan_id and status = 'active' and location is null
                 and location_poll_opened_at is not null and location_poll_closed_at is null) then
    return;
  end if;
  if exists (
      select 1
        from (select host_id as user_id from plans where plan_id = p_plan_id
              union
              select user_id from plan_participants
               where plan_id = p_plan_id and status in ('invited', 'confirmed')) m
       where not exists (select 1 from plan_location_votes v
                           join plan_location_suggestions s using (suggestion_id)
                          where s.plan_id = p_plan_id and v.user_id = m.user_id)) then
    return;
  end if;
  perform private.close_location_poll(p_plan_id);
end;
$$;

-- The host ends the poll early
create or replace function public.end_location_poll(p_plan_id bigint)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from plans where plan_id = p_plan_id and host_id = auth.uid()) then
    raise exception 'Only the host can end the poll';
  end if;
  if not exists (select 1 from plans where plan_id = p_plan_id and status = 'active' and location is null
                 and location_poll_opened_at is not null and location_poll_closed_at is null) then
    raise exception 'The poll is closed';
  end if;
  perform private.close_location_poll(p_plan_id);
end;
$$;

-- Votes only while the poll is open (not after a tie)
create or replace function public.guard_location_vote()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  v_plan bigint := private.suggestion_plan(new.suggestion_id);
  p plans%rowtype;
begin
  if new.user_id is distinct from auth.uid() then raise exception 'Vote as yourself'; end if;
  select * into p from plans where plan_id = v_plan;
  if not private.is_plan_member(v_plan) then raise exception 'Only people in the plan can vote'; end if;
  if p.status <> 'active' or p.location is not null or p.location_poll_opened_at is null
     or p.location_poll_closed_at is not null then
    raise exception 'The poll is closed';
  end if;
  if exists (select 1 from plan_location_votes v join plan_location_suggestions s using (suggestion_id)
             where s.plan_id = v_plan and v.user_id = new.user_id) then
    raise exception 'You already voted';
  end if;
  return new;
end;
$$;

create or replace function public.after_location_vote()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.close_poll_if_all_voted(private.suggestion_plan(new.suggestion_id));
  return null;
end;
$$;
create trigger plan_location_votes_close
  after insert on public.plan_location_votes
  for each row execute function public.after_location_vote();

-- Someone left or declined: the rest may all have voted already
create or replace function public.after_participant_change_poll()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.close_poll_if_all_voted(coalesce(new.plan_id, old.plan_id));
  return null;
end;
$$;
create trigger plan_participants_poll
  after update of status or delete on public.plan_participants
  for each row execute function public.after_participant_change_poll();

-- No new or removed suggestions once the poll is out
create or replace function public.guard_location_suggestion()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare p plans%rowtype;
begin
  if current_setting('squadle.internal', true) = 'on' then return new; end if;
  if new.suggested_by is distinct from auth.uid() then raise exception 'Suggest places as yourself'; end if;
  select * into p from plans where plan_id = new.plan_id;
  if not private.is_plan_member(new.plan_id) then
    raise exception 'Only people in the plan can suggest a place';
  end if;
  if p.status <> 'active' then raise exception 'This plan was cancelled'; end if;
  if p.location is not null then raise exception 'The plan already has a place'; end if;
  if p.location_poll_opened_at is not null then raise exception 'The poll is already out'; end if;
  new.location := trim(new.location);
  return new;
end;
$$;

create or replace function public.guard_location_suggestion_delete()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if current_setting('squadle.internal', true) = 'on' then return old; end if;
  if exists (select 1 from plans where plan_id = old.plan_id and location is null
             and location_poll_opened_at is not null) then
    raise exception 'The poll is already out';
  end if;
  return old;
end;
$$;
create trigger plan_location_suggestions_guard_delete
  before delete on public.plan_location_suggestions
  for each row execute function public.guard_location_suggestion_delete();

-- Plans: while the poll is open the place is the group's (only the result sets it);
-- after a tie the host picks one of the tied places.
create or replace function public.guard_plan()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare v_internal boolean := current_setting('squadle.internal', true) = 'on';
begin
  if tg_op = 'UPDATE' then
    if new.host_id <> old.host_id then
      raise exception 'You can''t hand a plan to someone else';
    end if;
    if old.status = 'cancelled' then
      raise exception 'This plan was cancelled';
    end if;
  end if;
  if new.plan_date is not null and new.plan_date < private.today_il()
     and (tg_op = 'INSERT' or new.plan_date is distinct from old.plan_date) then
    raise exception 'A plan can''t be set in the past';
  end if;

  if tg_op = 'INSERT' then
    new.location_poll_opened_at := null;
    new.location_poll_closed_at := null;
    return new;
  end if;

  if new.location_poll_opened_at is not null and old.location_poll_opened_at is null then
    if new.location is not null then raise exception 'The plan already has a place'; end if;
    if (select count(*) from plan_location_suggestions where plan_id = new.plan_id) < 2 then
      raise exception 'A poll needs at least 2 suggestions';
    end if;
    new.location_poll_opened_at := now();
  elsif new.location_poll_opened_at is distinct from old.location_poll_opened_at
        and new.location_poll_opened_at is not null then
    new.location_poll_opened_at := old.location_poll_opened_at;
  end if;

  if new.location is distinct from old.location and not v_internal
     and old.location_poll_opened_at is not null then
    if old.location_poll_closed_at is null then
      raise exception 'Everyone is voting on the place';
    end if;
    if new.location is null or lower(trim(new.location)) not in
       (select lower(trim(l)) from private.location_poll_leaders(new.plan_id) l) then
      raise exception 'Pick one of the tied places';
    end if;
  end if;

  if new.location is not null then
    new.location_poll_opened_at := null;
    new.location_poll_closed_at := null;
  end if;
  return new;
end;
$$;

-- New date, time or place → everyone in the plan. A place the poll decided →
-- everyone in the plan, the host too (no one did it; on a tie the host did).
create or replace function public.notify_plan_change()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare v_decided boolean := new.location is distinct from old.location
                              and old.location_poll_opened_at is not null and new.location is not null;
        v_actor uuid := case when current_setting('squadle.internal', true) = 'on' then null else new.host_id end;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.notify(pp.user_id, new.host_id, 'plan_cancelled', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status in ('confirmed', 'invited', 'requested');
    return new;
  end if;
  if v_decided then
    perform private.notify(m.user_id, v_actor, 'location_decided', null, new.plan_id)
       from (select new.host_id as user_id
             union
             select user_id from plan_participants
              where plan_id = new.plan_id and status in ('confirmed', 'invited')) m;
  end if;
  if new.plan_date is distinct from old.plan_date
     or new.start_time is distinct from old.start_time
     or (new.location is distinct from old.location and not v_decided) then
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

-- =====================================================================
-- MARKING FREE TIME ON THE GRID
-- =====================================================================
-- Paint a range on a day as free (merged with my touching marks) or not free
-- (my marks there are cut). Runs as me: the RLS and guards on PLAN_AVAILABILITY apply.
create or replace function public.paint_availability(
  p_plan_id bigint, p_date date, p_start time, p_end time, p_free boolean)
returns void language plpgsql security invoker set search_path = public, private as $$
declare
  v_start time := p_start;
  v_end   time := p_end;
  m record;
begin
  if p_end <= p_start or p_start >= '24:00' then
    raise exception 'The end time should be after the start';
  end if;
  if p_free then
    select least(v_start, min(start_time)), greatest(v_end, max(end_time)) into v_start, v_end
      from plan_availability
     where plan_id = p_plan_id and user_id = auth.uid() and avail_date = p_date
       and start_time <= p_end and end_time >= p_start;
    delete from plan_availability
     where plan_id = p_plan_id and user_id = auth.uid() and avail_date = p_date
       and start_time <= p_end and end_time >= p_start;
    insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
    values (p_plan_id, auth.uid(), p_date, v_start, v_end);
  else
    for m in
      delete from plan_availability
       where plan_id = p_plan_id and user_id = auth.uid() and avail_date = p_date
         and start_time < p_end and end_time > p_start
      returning start_time, end_time
    loop
      if m.start_time < p_start then
        insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
        values (p_plan_id, auth.uid(), p_date, m.start_time, p_start);
      end if;
      if m.end_time > p_end then
        insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
        values (p_plan_id, auth.uid(), p_date, p_end, m.end_time);
      end if;
    end loop;
  end if;
end;
$$;

-- Editing marks rewrites rows, so "once per person" is checked on the notifications
create or replace function public.notify_plan_availability()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from notifications
                 where type = 'availability_marked' and plan_id = new.plan_id and actor_id = new.user_id) then
    perform private.notify((select host_id from plans where plan_id = new.plan_id),
                           new.user_id, 'availability_marked', null, new.plan_id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- grants
revoke execute on function public.end_location_poll(bigint) from public, anon;
grant execute on function public.end_location_poll(bigint) to authenticated;
revoke execute on function public.paint_availability(bigint, date, time, time, boolean) from public, anon;
grant execute on function public.paint_availability(bigint, date, time, time, boolean) to authenticated;
revoke execute on function private.location_poll_leaders(bigint), private.close_location_poll(bigint),
  private.close_poll_if_all_voted(bigint) from public, anon, authenticated;
revoke execute on function public.after_location_vote(), public.after_participant_change_poll(),
  public.guard_location_suggestion_delete() from public, anon, authenticated;

comment on column public.plans.location_poll_closed_at is
  'When the place poll ended in a tie (the host picks between the tied places). Null while voting.';

insert into supabase_migrations.schema_migrations (version, name) values
  ('20261206000011', 'group_poll_and_grid')
on conflict do nothing;
commit;
