-- =====================================================================
-- Squadle — stage 4: plans and the overlap map (F11–F15)
-- (A "plan" in the app is a COORDINATION in the DSD.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- What the organizer or an admin may change directly: the title, the
-- reply-by date, and cancelling. The date range stays fixed once people
-- have marked times, and closing goes through close_coordination below,
-- which creates the meetup at the same time.
-- ---------------------------------------------------------------------
revoke update on public.coordinations from authenticated, anon;
grant update (title, respond_by, status) on public.coordinations to authenticated;

create or replace function public.guard_coordination_close()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'closed' and new.meeting_id is null then
    raise exception 'Pick a time to close the plan';
  end if;
  if new.respond_by is not null and new.respond_by > new.range_end then
    raise exception 'The reply-by date must be within the date range';
  end if;
  return new;
end;
$$;

create trigger coordinations_guard_close
  before update on public.coordinations
  for each row execute function public.guard_coordination_close();

-- ---------------------------------------------------------------------
-- F12: save my marks in one go. My old marks for the plan are replaced by
-- the new set, so the board always matches what I last saved. Runs as the
-- caller: RLS and the availability triggers still apply to every row.
-- p_slots: [{"date": "2026-12-10", "part": "evening"}, ...]
-- ---------------------------------------------------------------------
create or replace function public.set_my_availability(p_coordination_id bigint, p_slots jsonb)
returns integer
language plpgsql security invoker set search_path = public, private as $$
declare
  n integer;
  st text;
begin
  if auth.uid() is null then
    raise exception 'Log in first';
  end if;
  -- RLS: only group members can see the plan
  select status into st from coordinations where coordination_id = p_coordination_id;
  if st is null then
    raise exception 'We couldn''t find that plan';
  end if;
  if st <> 'open' then
    raise exception 'This plan is closed, so times can''t change';
  end if;

  delete from availabilities where coordination_id = p_coordination_id and user_id = auth.uid();

  insert into availabilities (coordination_id, user_id, slot_date, day_part)
  select distinct p_coordination_id, auth.uid(), (s ->> 'date')::date, s ->> 'part'
  from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) s;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------
-- F15: the organizer (or a group admin) picks a slot. In one transaction:
-- a meetup is created, every group member is added as a participant, and
-- the plan is closed and linked to the meetup.
-- ---------------------------------------------------------------------
create or replace function public.close_coordination(
  p_coordination_id bigint,
  p_date date,
  p_start_time time default null,
  p_location text default null,
  p_title text default null
)
returns bigint
language plpgsql security definer set search_path = public, private as $$
declare
  c coordinations%rowtype;
  m bigint;
begin
  select * into c from coordinations where coordination_id = p_coordination_id for update;
  if c.coordination_id is null or not is_group_member(c.group_id) then
    raise exception 'We couldn''t find that plan';
  end if;
  if c.created_by <> auth.uid() and not is_group_admin(c.group_id) then
    raise exception 'Only the organizer or a group admin can pick the time';
  end if;
  if c.status <> 'open' then
    raise exception 'This plan is already closed';
  end if;
  if p_date < c.range_start or p_date > c.range_end then
    raise exception 'That date is outside the plan''s range';
  end if;
  if p_date < today_il() then
    raise exception 'That date has already passed';
  end if;

  insert into meetings (group_id, created_by, title, meeting_date, start_time, location)
  values (c.group_id, auth.uid(), coalesce(nullif(trim(p_title), ''), c.title), p_date, p_start_time,
          nullif(trim(p_location), ''))
  returning meeting_id into m;

  insert into meeting_participants (meeting_id, user_id)
  select m, user_id from group_members where group_id = c.group_id;

  update coordinations set status = 'closed', meeting_id = m where coordination_id = c.coordination_id;
  return m;
end;
$$;

revoke execute on function public.set_my_availability(bigint, jsonb) from public, anon;
revoke execute on function public.close_coordination(bigint, date, time, text, text) from public, anon;
grant  execute on function public.set_my_availability(bigint, jsonb) to authenticated;
grant  execute on function public.close_coordination(bigint, date, time, text, text) to authenticated;
