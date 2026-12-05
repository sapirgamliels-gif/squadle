-- =====================================================================
-- Squadle — business rules (SPEC.md + DECISIONS.md), enforced in the database
-- Helpers live in schema "private", which the API doesn't expose.
-- =====================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

-- ------------------------------------------------------------------ helpers
create or replace function private.today_il()
returns date language sql stable as $$
  select (now() at time zone 'Asia/Jerusalem')::date;
$$;

-- Israeli phone numbers in any common form → 0501234567. Null when it isn't one.
create or replace function private.normalize_phone(p text)
returns text language sql immutable as $$
  select case when n ~ '^0\d{8,9}$' then n end
  from (select case when d like '972%' then '0' || substr(d, 4) else d end as n
        from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x) y;
$$;

create or replace function private.are_friends(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from friendships
                 where status = 'accepted'
                   and least(requester_id, addressee_id) = least(p_a, p_b)
                   and greatest(requester_id, addressee_id) = greatest(p_a, p_b));
$$;

-- Who may see a free slot: the owner; all friends; or (custom) the chosen
-- friends and the people in the chosen groups right now (live).
create or replace function private.can_see_slot(p_slot_id bigint, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (
    select 1 from free_slots s
    where s.slot_id = p_slot_id
      and (s.owner_id = p_user
           or (s.visibility = 'all_friends' and are_friends(s.owner_id, p_user))
           or (s.visibility = 'custom' and (
                 exists (select 1 from free_slot_visible_friends v
                         where v.slot_id = s.slot_id and v.user_id = p_user)
              or exists (select 1 from free_slot_visible_groups g
                         join friend_group_members m on m.group_id = g.group_id
                         where g.slot_id = s.slot_id and m.member_id = p_user))))
  );
$$;

create or replace function private.is_plan_host(p_plan_id bigint, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from plans where plan_id = p_plan_id and host_id = p_user);
$$;

create or replace function private.participation_status(p_plan_id bigint, p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = public, private as $$
  select status from plan_participants where plan_id = p_plan_id and user_id = p_user;
$$;

-- Who may see a plan:
--   • the host and confirmed participants;
--   • an active plan: anyone with a participation row (invited, asking to
--     join, or who declined, was declined or left — so they can ask again);
--   • an active plan: all the host's friends, or (custom) the chosen friends
--     and the people in the chosen groups right now (live).
-- A cancelled plan is seen only by the host and its confirmed participants.
create or replace function private.can_see_plan(p_plan_id bigint, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (
    select 1 from plans p
    left join plan_participants pp on pp.plan_id = p.plan_id and pp.user_id = p_user
    where p.plan_id = p_plan_id
      and (p.host_id = p_user
           or pp.status = 'confirmed'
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

-- Album access: confirmed participants (the host is one)
create or replace function private.is_confirmed(p_plan_id bigint, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from plan_participants
                 where plan_id = p_plan_id and user_id = p_user and status = 'confirmed');
$$;

-- The album opens on the plan's date: an active plan with a date that has arrived
create or replace function private.album_is_open(p_plan_id bigint)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from plans
                 where plan_id = p_plan_id and status = 'active'
                   and plan_date is not null and plan_date <= today_il());
$$;

-- Whose name and photo I may see: myself; anyone I have a friendship row
-- with (any status, so requests show names); and the host and participants
-- of plans I can see.
create or replace function private.can_see_user(p_target uuid, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select p_target = p_user
      or exists (select 1 from friendships
                 where least(requester_id, addressee_id) = least(p_target, p_user)
                   and greatest(requester_id, addressee_id) = greatest(p_target, p_user))
      or exists (select 1 from plans p
                 where p.host_id = p_target and can_see_plan(p.plan_id, p_user))
      or exists (select 1 from plan_participants pp
                 where pp.user_id = p_target and can_see_plan(pp.plan_id, p_user)
                   and (pp.status = 'confirmed' or is_plan_host(pp.plan_id, p_user)));
$$;

-- Notifications are written only here (by triggers), never by the app
create or replace function private.notify(
  p_recipient uuid, p_actor uuid, p_type text, p_friendship_id bigint default null, p_plan_id bigint default null)
returns void language sql security definer set search_path = public, private as $$
  insert into notifications (recipient_id, actor_id, type, friendship_id, plan_id)
  select p_recipient, p_actor, p_type, p_friendship_id, p_plan_id
  where p_recipient is distinct from p_actor;
$$;

-- =====================================================================
-- USERS
-- =====================================================================

-- Sign-up: one USERS row per auth account, from the sign-up form's metadata.
-- A phone number that's missing, malformed or taken stops the sign-up.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_phone text := private.normalize_phone(meta->>'phone');
begin
  if v_phone is null then
    raise exception 'Enter a valid phone number' using errcode = '22023';
  end if;
  if exists (select 1 from public.users where phone = v_phone) then
    raise exception 'There''s already an account with this phone number' using errcode = '23505';
  end if;
  insert into public.users (user_id, first_name, last_name, email, phone)
  values (new.id, trim(coalesce(meta->>'first_name', '')), trim(coalesce(meta->>'last_name', '')),
          lower(new.email), v_phone);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- The profile's email follows the login email
create or replace function public.handle_auth_email_change()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  update public.users set email = lower(new.email) where user_id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_auth_email_change();

-- Phone numbers are stored normalized, so every format of a number is the same number
create or replace function public.normalize_user_phone()
returns trigger language plpgsql as $$
begin
  if new.phone is distinct from old.phone then
    new.phone := coalesce(private.normalize_phone(new.phone), new.phone);
  end if;
  return new;
end;
$$;

create trigger users_normalize_phone
  before update on public.users
  for each row execute function public.normalize_user_phone();

-- =====================================================================
-- FRIENDSHIPS
-- =====================================================================

-- Only the addressee answers a pending request; an answer is final.
create or replace function public.guard_friendship_update()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.requester_id <> old.requester_id or new.addressee_id <> old.addressee_id then
    raise exception 'You can''t change who a friend request is between';
  end if;
  if new.status <> old.status then
    if old.status <> 'pending' then
      raise exception 'This request was already answered';
    end if;
    if auth.uid() is not null and auth.uid() <> old.addressee_id then
      raise exception 'Only the person who got the request can answer it';
    end if;
    new.responded_at := now();
  end if;
  return new;
end;
$$;

create trigger friendships_guard_update
  before update on public.friendships
  for each row execute function public.guard_friendship_update();

create or replace function public.notify_friendship()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.notify(new.addressee_id, new.requester_id, 'friend_request', new.friendship_id);
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    perform private.notify(new.requester_id, new.addressee_id, 'friend_accepted', new.friendship_id);
  end if;
  return new;
end;
$$;

create trigger friendships_notify
  after insert or update on public.friendships
  for each row execute function public.notify_friendship();

-- When a friendship ends (an accepted one is removed): the two are taken off
-- each other's private groups and visibility lists, and pending invites and
-- join requests between them are cancelled. Plans they already joined stay.
create or replace function public.handle_friendship_ended()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  a uuid := old.requester_id;
  b uuid := old.addressee_id;
begin
  if old.status <> 'accepted' then
    return old;
  end if;
  delete from friend_group_members m using friend_groups g
   where m.group_id = g.group_id
     and ((g.owner_id = a and m.member_id = b) or (g.owner_id = b and m.member_id = a));
  delete from free_slot_visible_friends v using free_slots s
   where v.slot_id = s.slot_id
     and ((s.owner_id = a and v.user_id = b) or (s.owner_id = b and v.user_id = a));
  delete from plan_visible_friends v using plans p
   where v.plan_id = p.plan_id
     and ((p.host_id = a and v.user_id = b) or (p.host_id = b and v.user_id = a));
  perform set_config('squadle.internal', 'on', true);
  delete from plan_participants pp using plans p
   where pp.plan_id = p.plan_id
     and pp.status in ('invited', 'requested')
     and ((p.host_id = a and pp.user_id = b) or (p.host_id = b and pp.user_id = a));
  perform set_config('squadle.internal', 'off', true);
  return old;
end;
$$;

create trigger friendships_ended
  after delete on public.friendships
  for each row execute function public.handle_friendship_ended();

-- =====================================================================
-- FRIEND GROUPS (private lists): only the owner's accepted friends
-- =====================================================================
create or replace function public.guard_group_member()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare owner uuid;
begin
  select owner_id into owner from friend_groups where group_id = new.group_id;
  if not private.are_friends(owner, new.member_id) then
    raise exception 'Only your friends can be added to a group';
  end if;
  return new;
end;
$$;

create trigger friend_group_members_guard
  before insert or update on public.friend_group_members
  for each row execute function public.guard_group_member();

-- =====================================================================
-- FREE SLOTS: not in the past; audiences are the owner's groups and friends
-- =====================================================================
create or replace function public.guard_free_slot()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'You can''t move free time to someone else';
  end if;
  if (tg_op = 'INSERT' or new.slot_date <> old.slot_date) and new.slot_date < private.today_il() then
    raise exception 'Free time can''t be in the past';
  end if;
  return new;
end;
$$;

create trigger free_slots_guard
  before insert or update on public.free_slots
  for each row execute function public.guard_free_slot();

create or replace function public.guard_slot_audience()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare owner uuid;
begin
  select owner_id into owner from free_slots where slot_id = new.slot_id;
  if tg_table_name = 'free_slot_visible_groups' then
    if not exists (select 1 from friend_groups where group_id = new.group_id and owner_id = owner) then
      raise exception 'You can only pick your own groups';
    end if;
  elsif not private.are_friends(owner, new.user_id) then
    raise exception 'You can only pick your friends';
  end if;
  return new;
end;
$$;

create trigger free_slot_visible_groups_guard
  before insert or update on public.free_slot_visible_groups
  for each row execute function public.guard_slot_audience();
create trigger free_slot_visible_friends_guard
  before insert or update on public.free_slot_visible_friends
  for each row execute function public.guard_slot_audience();

-- =====================================================================
-- PLANS
-- =====================================================================

-- The host joins their own plan as a confirmed participant
create or replace function public.handle_new_plan()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform set_config('squadle.internal', 'on', true);
  insert into plan_participants (plan_id, user_id, status) values (new.plan_id, new.host_id, 'confirmed');
  perform set_config('squadle.internal', 'off', true);
  return new;
end;
$$;

create trigger on_plan_created
  after insert on public.plans
  for each row execute function public.handle_new_plan();

-- Not in the past; a cancelled plan stays cancelled and can't be edited
create or replace function public.guard_plan()
returns trigger language plpgsql as $$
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
  return new;
end;
$$;

create trigger plans_guard
  before insert or update on public.plans
  for each row execute function public.guard_plan();

-- Cancelled → everyone involved hears about it. New date, time or place → confirmed participants do.
create or replace function public.notify_plan_change()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.notify(pp.user_id, new.host_id, 'plan_cancelled', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status in ('confirmed', 'invited', 'requested');
  elsif new.plan_date is distinct from old.plan_date
     or new.start_time is distinct from old.start_time
     or new.location is distinct from old.location then
    perform private.notify(pp.user_id, new.host_id, 'plan_updated', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status = 'confirmed';
  end if;
  return new;
end;
$$;

create trigger plans_notify
  after update on public.plans
  for each row execute function public.notify_plan_change();

create or replace function public.guard_plan_audience()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare host uuid;
begin
  select host_id into host from plans where plan_id = new.plan_id;
  if tg_table_name = 'plan_visible_groups' then
    if not exists (select 1 from friend_groups where group_id = new.group_id and owner_id = host) then
      raise exception 'You can only pick your own groups';
    end if;
  elsif not private.are_friends(host, new.user_id) then
    raise exception 'You can only pick your friends';
  end if;
  return new;
end;
$$;

create trigger plan_visible_groups_guard
  before insert or update on public.plan_visible_groups
  for each row execute function public.guard_plan_audience();
create trigger plan_visible_friends_guard
  before insert or update on public.plan_visible_friends
  for each row execute function public.guard_plan_audience();

-- =====================================================================
-- PLAN PARTICIPANTS: who may make each move
--   invited   → confirmed / declined        (the invited person)
--   requested → confirmed / rejected        (the host)
--   confirmed → left                        (the participant; not the host)
--   declined / rejected / left → requested  (the person, if they can see the plan)
--   declined / rejected / left → invited    (the host, to a friend)
-- =====================================================================
create or replace function public.guard_participation()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  p plans%rowtype;
  me uuid := auth.uid();
begin
  if current_setting('squadle.internal', true) = 'on' or me is null then
    return coalesce(new, old);
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Leave the plan instead';
  end if;

  select * into p from plans where plan_id = new.plan_id;
  if p.status <> 'active' then
    raise exception 'This plan was cancelled';
  end if;

  if tg_op = 'UPDATE' then
    if new.plan_id <> old.plan_id or new.user_id <> old.user_id then
      raise exception 'You can''t move a participant';
    end if;
    if new.status = old.status then
      return new;
    end if;
  end if;

  if new.status = 'invited' then
    if me <> p.host_id then raise exception 'Only the host can invite people'; end if;
    if new.user_id = p.host_id then raise exception 'You''re already in your own plan'; end if;
    if not private.are_friends(p.host_id, new.user_id) then raise exception 'You can only invite your friends'; end if;
    if tg_op = 'UPDATE' and old.status not in ('declined', 'rejected', 'left') then
      raise exception 'They''re already part of this plan';
    end if;
  elsif new.status = 'requested' then
    if me <> new.user_id then raise exception 'Only you can ask to join'; end if;
    if new.user_id = p.host_id then raise exception 'You''re already in your own plan'; end if;
    if not private.can_see_plan(p.plan_id, me) or not private.are_friends(p.host_id, me) then
      raise exception 'We couldn''t find that plan';
    end if;
    if tg_op = 'UPDATE' and old.status not in ('declined', 'rejected', 'left') then
      raise exception 'You''re already part of this plan';
    end if;
  elsif tg_op = 'INSERT' then
    raise exception 'A new participant starts as invited or as a join request';
  elsif new.status in ('confirmed', 'declined') and old.status = 'invited' then
    if me <> new.user_id then raise exception 'Only the invited person can answer'; end if;
  elsif new.status in ('confirmed', 'rejected') and old.status = 'requested' then
    if me <> p.host_id then raise exception 'Only the host can answer join requests'; end if;
  elsif new.status = 'left' and old.status = 'confirmed' then
    if me <> new.user_id then raise exception 'Only you can leave the plan'; end if;
    if new.user_id = p.host_id then raise exception 'The host can''t leave. Cancel the plan instead'; end if;
  else
    raise exception 'That change isn''t allowed';
  end if;

  if tg_op = 'UPDATE' then
    new.responded_at := case when new.status in ('invited', 'requested') then null else now() end;
    if new.status in ('invited', 'requested') then
      new.created_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger plan_participants_guard
  before insert or update or delete on public.plan_participants
  for each row execute function public.guard_participation();

create or replace function public.notify_participation()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare host uuid;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;
  select host_id into host from plans where plan_id = new.plan_id;
  if new.status = 'invited' then
    perform private.notify(new.user_id, host, 'plan_invite', null, new.plan_id);
  elsif new.status = 'requested' then
    perform private.notify(host, new.user_id, 'join_request', null, new.plan_id);
  elsif tg_op = 'UPDATE' and old.status = 'requested' and new.status = 'confirmed' then
    perform private.notify(new.user_id, host, 'join_approved', null, new.plan_id);
  elsif tg_op = 'UPDATE' and old.status = 'requested' and new.status = 'rejected' then
    perform private.notify(new.user_id, host, 'join_rejected', null, new.plan_id);
  elsif tg_op = 'UPDATE' and new.status = 'left' then
    perform private.notify(host, new.user_id, 'participant_left', null, new.plan_id);
  end if;
  return new;
end;
$$;

create trigger plan_participants_notify
  after insert or update on public.plan_participants
  for each row execute function public.notify_participation();

-- A suggestion goes with a pending join request, made by the person asking
create or replace function public.guard_join_suggestion()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare pp plan_participants%rowtype;
begin
  select * into pp from plan_participants where participation_id = new.participation_id;
  if pp.status <> 'requested' or pp.user_id is distinct from auth.uid() then
    raise exception 'Suggestions go with your own join request';
  end if;
  return new;
end;
$$;

create trigger join_suggestions_guard
  before insert or update on public.join_suggestions
  for each row execute function public.guard_join_suggestion();

-- =====================================================================
-- ALBUM: confirmed participants add photos and notes once the plan's date arrives
-- =====================================================================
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
    raise exception 'The album opens on the day of the plan';
  end if;
  return new;
end;
$$;

create trigger plan_photos_guard
  before insert on public.plan_photos
  for each row execute function public.guard_album_item();
create trigger plan_notes_guard
  before insert on public.plan_notes
  for each row execute function public.guard_album_item();
