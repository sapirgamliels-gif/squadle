-- =====================================================================
-- Squadle — functions the app calls (supabase.rpc)
-- Most run as the caller (security invoker), so RLS and the guard
-- triggers still apply. The few security definer ones say why.
-- =====================================================================

-- ------------------------------------------------------------ profile
-- My own row, with my email and phone (others never see those columns)
create or replace function public.my_profile()
returns table (user_id uuid, first_name text, last_name text, email text, phone text,
               avatar_url text, created_at timestamptz)
language sql stable security definer set search_path = public, private as $$
  select user_id, first_name, last_name, email, phone, avatar_url, created_at
  from users where user_id = auth.uid();
$$;

-- Sign-up check, so the form can say the number is taken before creating the account
create or replace function public.is_phone_registered(p_phone text)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from users where phone = private.normalize_phone(p_phone));
$$;

-- ------------------------------------------------------------ friends
-- Find a person by their full phone number (no partial matches, so numbers
-- can't be scanned). relation: self / friends / sent / received / none
create or replace function public.search_user_by_phone(p_phone text)
returns table (user_id uuid, first_name text, last_name text, avatar_url text,
               relation text, friendship_id bigint)
language sql stable security definer set search_path = public, private as $$
  select u.user_id, u.first_name, u.last_name, u.avatar_url,
         case
           when u.user_id = auth.uid() then 'self'
           when f.status = 'accepted' then 'friends'
           -- a declined request still looks "sent" to the person who sent it
           when f.requester_id = auth.uid() then 'sent'
           when f.status = 'pending' then 'received'
           else 'none'
         end,
         f.friendship_id
  from users u
  left join friendships f
    on least(f.requester_id, f.addressee_id) = least(u.user_id, auth.uid())
   and greatest(f.requester_id, f.addressee_id) = greatest(u.user_id, auth.uid())
  where auth.uid() is not null
    and u.phone = private.normalize_phone(p_phone);
$$;

-- Send a friend request. If they already asked me, this accepts it.
-- If I declined them before, my old answer is replaced by a new request.
-- Returns the relation afterwards: friends / sent
create or replace function public.send_friend_request(p_user uuid)
returns text language plpgsql security invoker set search_path = public, private as $$
declare
  me uuid := auth.uid();
  f  friendships%rowtype;
begin
  if me is null then raise exception 'Log in first'; end if;
  if p_user = me then raise exception 'That''s you'; end if;
  select * into f from friendships
   where least(requester_id, addressee_id) = least(me, p_user)
     and greatest(requester_id, addressee_id) = greatest(me, p_user);

  if found then
    if f.status = 'accepted' then return 'friends'; end if;
    if f.requester_id = me then return 'sent'; end if;          -- pending or declined: wait
    if f.status = 'pending' then                                -- they asked me: accept
      update friendships set status = 'accepted' where friendship_id = f.friendship_id;
      return 'friends';
    end if;
    delete from friendships where friendship_id = f.friendship_id;  -- I declined them before
  end if;

  insert into friendships (requester_id, addressee_id) values (me, p_user);
  return 'sent';
end;
$$;

-- Save a private Friend Group: its name and exactly these members (p_group_id null = new)
create or replace function public.save_friend_group(p_group_id bigint, p_name text, p_member_ids uuid[] default '{}')
returns bigint language plpgsql security invoker set search_path = public, private as $$
declare v_id bigint;
begin
  begin
    if p_group_id is null then
      insert into friend_groups (owner_id, name) values (auth.uid(), trim(p_name))
      returning group_id into v_id;
    else
      update friend_groups set name = trim(p_name)
       where group_id = p_group_id and owner_id = auth.uid()
      returning group_id into v_id;
      if v_id is null then raise exception 'We couldn''t find that group'; end if;
    end if;
  exception
    when unique_violation then raise exception 'You already have a group with this name';
    when check_violation then raise exception 'Give the group a name (up to 60 characters)';
  end;

  delete from friend_group_members
   where group_id = v_id and member_id <> all (coalesce(p_member_ids, '{}'));
  insert into friend_group_members (group_id, member_id)
    select v_id, m from unnest(p_member_ids) m
     where not exists (select 1 from friend_group_members x where x.group_id = v_id and x.member_id = m)
     group by m;
  return v_id;
end;
$$;

-- ---------------------------------------------------------- free time
-- Save a free time slot with its audience in one go (p_slot_id null = new).
-- Custom visibility needs at least one group or friend.
create or replace function public.save_free_slot(
  p_slot_id bigint, p_date date, p_start time, p_end time, p_note text,
  p_visibility text, p_group_ids bigint[] default '{}', p_friend_ids uuid[] default '{}')
returns bigint language plpgsql security invoker set search_path = public, private as $$
declare v_id bigint;
begin
  if p_visibility = 'custom' and coalesce(cardinality(p_group_ids), 0) + coalesce(cardinality(p_friend_ids), 0) = 0 then
    raise exception 'Pick who can see this free time';
  end if;
  begin
    if p_slot_id is null then
      insert into free_slots (owner_id, slot_date, start_time, end_time, note, visibility)
      values (auth.uid(), p_date, p_start, p_end, nullif(trim(p_note), ''), p_visibility)
      returning slot_id into v_id;
    else
      update free_slots
         set slot_date = p_date, start_time = p_start, end_time = p_end,
             note = nullif(trim(p_note), ''), visibility = p_visibility
       where slot_id = p_slot_id and owner_id = auth.uid()
      returning slot_id into v_id;
      if v_id is null then raise exception 'We couldn''t find that free time'; end if;
    end if;
  exception when exclusion_violation then
    raise exception 'This overlaps free time you already marked';
  end;

  delete from free_slot_visible_groups where slot_id = v_id;
  delete from free_slot_visible_friends where slot_id = v_id;
  if p_visibility = 'custom' then
    insert into free_slot_visible_groups (slot_id, group_id)
      select v_id, g from unnest(p_group_ids) g group by g;
    insert into free_slot_visible_friends (slot_id, user_id)
      select v_id, f from unnest(p_friend_ids) f group by f;
  end if;
  return v_id;
end;
$$;

-- -------------------------------------------------------------- plans
-- Who can see a plan (visibility + the chosen groups and friends)
create or replace function public.set_plan_audience(
  p_plan_id bigint, p_visibility text, p_group_ids bigint[] default '{}', p_friend_ids uuid[] default '{}')
returns void language plpgsql security invoker set search_path = public, private as $$
begin
  if not private.is_plan_host(p_plan_id) then
    raise exception 'Only the host can change who sees the plan';
  end if;
  if p_visibility = 'custom' and coalesce(cardinality(p_group_ids), 0) + coalesce(cardinality(p_friend_ids), 0) = 0 then
    raise exception 'Pick who can see this plan';
  end if;
  update plans set visibility = p_visibility where plan_id = p_plan_id and visibility <> p_visibility;
  delete from plan_visible_groups where plan_id = p_plan_id;
  delete from plan_visible_friends where plan_id = p_plan_id;
  if p_visibility = 'custom' then
    insert into plan_visible_groups (plan_id, group_id)
      select p_plan_id, g from unnest(p_group_ids) g group by g;
    insert into plan_visible_friends (plan_id, user_id)
      select p_plan_id, f from unnest(p_friend_ids) f group by f;
  end if;
end;
$$;

-- The people to invite: the chosen friends plus whoever is in my chosen groups now
create or replace function private.plan_invitees(p_group_ids bigint[], p_friend_ids uuid[])
returns setof uuid language sql stable security invoker set search_path = public, private as $$
  select u from (
    select unnest(p_friend_ids) as u
    union
    select m.member_id from friend_group_members m
      join friend_groups g on g.group_id = m.group_id
     where m.group_id = any (p_group_ids) and g.owner_id = auth.uid()
  ) x
  where u is not null and u <> auth.uid();
$$;
grant execute on function private.plan_invitees(bigint[], uuid[]) to authenticated;

-- Invite friends, and the people in groups right now (a one-time copy).
-- People already invited, asking to join or in the plan are skipped;
-- people who declined, were declined or left are invited again.
-- Returns how many invites went out.
create or replace function public.invite_to_plan(
  p_plan_id bigint, p_group_ids bigint[] default '{}', p_friend_ids uuid[] default '{}')
returns integer language plpgsql security invoker set search_path = public, private as $$
declare
  v_count integer := 0;
  n integer;
begin
  if not private.is_plan_host(p_plan_id) then
    raise exception 'Only the host can invite people';
  end if;

  update plan_participants pp set status = 'invited'
   where pp.plan_id = p_plan_id
     and pp.user_id in (select private.plan_invitees(p_group_ids, p_friend_ids))
     and pp.status in ('declined', 'rejected', 'left');
  get diagnostics n = row_count;
  v_count := v_count + n;

  insert into plan_participants (plan_id, user_id, status)
    select p_plan_id, i, 'invited' from private.plan_invitees(p_group_ids, p_friend_ids) i
     where not exists (select 1 from plan_participants pp
                       where pp.plan_id = p_plan_id and pp.user_id = i);
  get diagnostics n = row_count;
  return v_count + n;
end;
$$;

-- Make a plan. Only the title is required; everything else can come later.
create or replace function public.create_plan(
  p_title text, p_date date default null, p_start time default null, p_location text default null,
  p_visibility text default 'all_friends',
  p_visible_group_ids bigint[] default '{}', p_visible_friend_ids uuid[] default '{}',
  p_invite_group_ids bigint[] default '{}', p_invite_friend_ids uuid[] default '{}')
returns bigint language plpgsql security invoker set search_path = public, private as $$
declare v_id bigint;
begin
  insert into plans (host_id, title, plan_date, start_time, location, visibility)
  values (auth.uid(), trim(p_title), p_date, p_start, nullif(trim(p_location), ''), p_visibility)
  returning plan_id into v_id;
  perform public.set_plan_audience(v_id, p_visibility, p_visible_group_ids, p_visible_friend_ids);
  perform public.invite_to_plan(v_id, p_invite_group_ids, p_invite_friend_ids);
  return v_id;
end;
$$;

-- Ask to join a plan, optionally suggesting a date, time or place.
-- Also used to ask again after leaving or being declined (one pending request at a time).
create or replace function public.request_to_join(
  p_plan_id bigint, p_date date default null, p_time time default null, p_location text default null)
returns bigint language plpgsql security invoker set search_path = public, private as $$
declare
  v_pid bigint;
  v_status text;
begin
  select participation_id, status into v_pid, v_status
    from plan_participants where plan_id = p_plan_id and user_id = auth.uid();

  if v_pid is null then
    insert into plan_participants (plan_id, user_id, status)
    values (p_plan_id, auth.uid(), 'requested')
    returning participation_id into v_pid;
  elsif v_status = 'requested' then
    null;                                           -- already asked: just update the suggestion
  elsif v_status = 'invited' then
    raise exception 'You''re invited. Accept the invite instead';
  elsif v_status = 'confirmed' then
    raise exception 'You''re already in this plan';
  else
    update plan_participants set status = 'requested' where participation_id = v_pid;
  end if;

  delete from join_suggestions where participation_id = v_pid;
  if p_date is not null or p_time is not null or nullif(trim(p_location), '') is not null then
    insert into join_suggestions (participation_id, suggested_date, suggested_time, suggested_location)
    values (v_pid, p_date, p_time, nullif(trim(p_location), ''));
  end if;
  return v_pid;
end;
$$;

-- Guests can only check whether a phone number is taken (sign-up form)
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.is_phone_registered(text) to anon;
