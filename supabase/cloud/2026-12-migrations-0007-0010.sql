-- Squadle: migrations 0007–0010 for the cloud project, in one transaction.
-- Paste into Supabase → SQL Editor and run once.
begin;

-- ==== 20261206000007_plan_invites_with_friend_request.sql
-- =====================================================================
-- Squadle — invite someone who isn't a friend yet to a plan
-- (DECISIONS: "Add a friend from plan creation")
--
-- The host finds a person by phone while inviting. A friend request goes out
-- with a plan invite waiting on it: once the request is accepted, the invite
-- is sent. Until then the person doesn't see the plan.
-- =====================================================================

-- 16 PENDING_PLAN_INVITES: plan invites waiting for a friend request to be
-- accepted. A junction (friendship × plan) with no lifecycle of its own:
-- it's turned into an invite, or removed with the request, so a composite key.
create table public.pending_plan_invites (
  friendship_id bigint not null references public.friendships (friendship_id) on delete cascade,
  plan_id       bigint not null references public.plans (plan_id) on delete cascade,
  primary key (friendship_id, plan_id)
);
create index pending_plan_invites_plan_idx on public.pending_plan_invites (plan_id);

-- Only the plan's host, who sent the (still pending) friend request, puts one here
create or replace function public.guard_pending_plan_invite()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  f friendships%rowtype;
  p plans%rowtype;
begin
  if current_setting('squadle.internal', true) = 'on' or auth.uid() is null then
    return new;
  end if;
  select * into f from friendships where friendship_id = new.friendship_id;
  select * into p from plans where plan_id = new.plan_id;
  if p.host_id is distinct from auth.uid() then raise exception 'Only the host can invite people'; end if;
  if p.status <> 'active' then raise exception 'This plan was cancelled'; end if;
  if f.requester_id is distinct from auth.uid() or f.status <> 'pending' then
    raise exception 'Send them a friend request first';
  end if;
  return new;
end;
$$;

create trigger pending_plan_invites_guard
  before insert on public.pending_plan_invites
  for each row execute function public.guard_pending_plan_invite();

-- When the request is answered: accepted → the waiting invites are sent
-- (to plans still active, where the person isn't already involved);
-- declined → they're dropped. A cancelled request drops them by cascade.
create or replace function public.handle_friendship_answered()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'accepted' then
    perform set_config('squadle.internal', 'on', true);
    update plan_participants pp set status = 'invited', responded_at = null, created_at = now()
      from pending_plan_invites w join plans p on p.plan_id = w.plan_id
     where w.friendship_id = new.friendship_id
       and pp.plan_id = w.plan_id and pp.user_id = new.addressee_id
       and p.status = 'active' and p.host_id = new.requester_id
       and pp.status in ('declined', 'rejected', 'left');
    insert into plan_participants (plan_id, user_id, status)
      select w.plan_id, new.addressee_id, 'invited'
        from pending_plan_invites w join plans p on p.plan_id = w.plan_id
       where w.friendship_id = new.friendship_id
         and p.status = 'active' and p.host_id = new.requester_id
         and not exists (select 1 from plan_participants pp
                         where pp.plan_id = w.plan_id and pp.user_id = new.addressee_id);
    perform set_config('squadle.internal', 'off', true);
  end if;
  delete from pending_plan_invites where friendship_id = new.friendship_id;
  return new;
end;
$$;

create trigger friendships_answered
  after update of status on public.friendships
  for each row when (old.status = 'pending' and new.status <> 'pending')
  execute function public.handle_friendship_answered();

-- RLS: the host sees and withdraws their own waiting invites; adding goes through
-- invite_new_friend() below. The person invited doesn't see them (or the plan) yet.
alter table public.pending_plan_invites enable row level security;
revoke all on public.pending_plan_invites from anon, authenticated;
grant select, insert, delete on public.pending_plan_invites to authenticated;
create policy pending_plan_invites_host on public.pending_plan_invites
  for all to authenticated
  using (private.is_plan_host(plan_id)) with check (private.is_plan_host(plan_id));

-- Invite someone to my plan whether or not we're friends yet.
-- Friends get the invite now. Otherwise a friend request goes out (or accepts
-- theirs, if they already asked me) with the invite waiting on it.
-- Returns 'invited' or 'requested'.
create or replace function public.invite_new_friend(p_plan_id bigint, p_user uuid)
returns text language plpgsql security invoker set search_path = public, private as $$
declare
  v_relation text;
  v_fid bigint;
begin
  if not private.is_plan_host(p_plan_id) then
    raise exception 'Only the host can invite people';
  end if;
  v_relation := public.send_friend_request(p_user);
  if v_relation = 'friends' then
    perform public.invite_to_plan(p_plan_id, '{}', array[p_user]);
    return 'invited';
  end if;
  select friendship_id into v_fid from friendships
   where requester_id = auth.uid() and addressee_id = p_user and status = 'pending';
  -- A request they declined stays declined (it still looks "sent" to me): nothing to wait on
  if v_fid is not null then
    insert into pending_plan_invites (friendship_id, plan_id) values (v_fid, p_plan_id)
    on conflict do nothing;
  end if;
  return 'requested';
end;
$$;

-- create_plan, now also taking people to invite who aren't friends yet
drop function public.create_plan(text, date, time, text, text, bigint[], uuid[], bigint[], uuid[]);
create or replace function public.create_plan(
  p_title text, p_date date default null, p_start time default null, p_location text default null,
  p_visibility text default 'all_friends',
  p_visible_group_ids bigint[] default '{}', p_visible_friend_ids uuid[] default '{}',
  p_invite_group_ids bigint[] default '{}', p_invite_friend_ids uuid[] default '{}',
  p_new_friend_ids uuid[] default '{}')
returns bigint language plpgsql security invoker set search_path = public, private as $$
declare
  v_id bigint;
  u uuid;
begin
  insert into plans (host_id, title, plan_date, start_time, location, visibility)
  values (auth.uid(), trim(p_title), p_date, p_start, nullif(trim(p_location), ''), p_visibility)
  returning plan_id into v_id;
  perform public.set_plan_audience(v_id, p_visibility, p_visible_group_ids, p_visible_friend_ids);
  perform public.invite_to_plan(v_id, p_invite_group_ids, p_invite_friend_ids);
  foreach u in array coalesce(p_new_friend_ids, '{}') loop
    perform public.invite_new_friend(v_id, u);
  end loop;
  return v_id;
end;
$$;

revoke execute on function public.invite_new_friend(bigint, uuid) from public, anon;
grant execute on function public.invite_new_friend(bigint, uuid) to authenticated;
revoke execute on function public.create_plan(text, date, time, text, text, bigint[], uuid[], bigint[], uuid[], uuid[]) from public, anon;
grant execute on function public.create_plan(text, date, time, text, text, bigint[], uuid[], bigint[], uuid[], uuid[]) to authenticated;
revoke execute on function public.guard_pending_plan_invite(), public.handle_friendship_answered() from public, anon, authenticated;

-- ==== 20261206000008_plan_details.sql
-- =====================================================================
-- Squadle — working out a plan's details together (DECISIONS)
--   • everyone in a plan sees who's invited
--   • a join request carries an optional short message (JOIN_SUGGESTIONS is gone)
--   • "Find a time": everyone in the plan marks when they're free; the host picks
--   • location suggestions, and an optional poll the host opens and closes
--   • new notification types; tables published for Supabase Realtime
-- "Everyone in the plan" = the host, invitees and confirmed participants.
-- =====================================================================

-- ------------------------------------------------------------ helpers
create or replace function private.is_plan_member(p_plan_id bigint, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from plans p where p.plan_id = p_plan_id and p.host_id = p_user)
      or exists (select 1 from plan_participants pp
                 where pp.plan_id = p_plan_id and pp.user_id = p_user and pp.status in ('invited', 'confirmed'));
$$;
grant execute on function private.is_plan_member(bigint, uuid) to authenticated;

-- ------------------------------------- everyone in a plan sees its invitees
-- (replaces "pending invites are visible only to the host"; join requests stay host-only)
drop policy plan_participants_select on public.plan_participants;
create policy plan_participants_select on public.plan_participants
  for select to authenticated
  using (user_id = auth.uid()
         or private.is_plan_host(plan_id)
         or (status = 'confirmed' and private.can_see_plan(plan_id))
         or (status = 'invited' and private.is_plan_member(plan_id)));

-- Names and photos: also the invitees of plans I'm in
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
                   and (pp.status = 'confirmed'
                        or is_plan_host(pp.plan_id, p_user)
                        or (pp.status = 'invited' and is_plan_member(pp.plan_id, p_user))));
$$;

-- --------------------------------- join requests: a message, no suggestions
drop function public.request_to_join(bigint, date, time, text);
drop table public.join_suggestions;
drop function public.guard_join_suggestion();

alter table public.plan_participants
  add column join_message text check (char_length(join_message) <= 200);
grant update (join_message) on public.plan_participants to authenticated;

-- Only the person asking writes the message, with their request
create or replace function public.guard_join_message()
returns trigger language plpgsql as $$
begin
  if current_setting('squadle.internal', true) = 'on' or auth.uid() is null then
    return new;
  end if;
  if new.join_message is distinct from (case when tg_op = 'UPDATE' then old.join_message end)
     and (new.user_id <> auth.uid() or new.status <> 'requested') then
    raise exception 'A message goes with your own join request';
  end if;
  new.join_message := nullif(trim(new.join_message), '');
  return new;
end;
$$;
create trigger plan_participants_join_message
  before insert or update on public.plan_participants
  for each row execute function public.guard_join_message();

-- Ask to join a plan, with an optional short message for the host.
-- Also used to ask again after leaving or being declined (one pending request at a time).
create or replace function public.request_to_join(p_plan_id bigint, p_message text default null)
returns bigint language plpgsql security invoker set search_path = public, private as $$
declare
  v_pid bigint;
  v_status text;
  v_message text := nullif(trim(p_message), '');
begin
  select participation_id, status into v_pid, v_status
    from plan_participants where plan_id = p_plan_id and user_id = auth.uid();

  if v_pid is null then
    insert into plan_participants (plan_id, user_id, status, join_message)
    values (p_plan_id, auth.uid(), 'requested', v_message)
    returning participation_id into v_pid;
  elsif v_status = 'requested' then
    update plan_participants set join_message = v_message where participation_id = v_pid;
  elsif v_status = 'invited' then
    raise exception 'You''re invited. Accept the invite instead';
  elsif v_status = 'confirmed' then
    raise exception 'You''re already in this plan';
  else
    update plan_participants set status = 'requested', join_message = v_message where participation_id = v_pid;
  end if;
  return v_pid;
end;
$$;

-- ------------------------------------------------- notification types
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted',
  'plan_invite', 'join_request', 'join_approved', 'join_rejected',
  'plan_cancelled', 'plan_updated', 'participant_left',
  'availability_marked', 'location_suggested', 'location_poll'));

-- =====================================================================
-- FIND A TIME
-- =====================================================================
-- 17 PLAN_AVAILABILITY: when someone in the plan is free for it.
-- "All day" is stored as 00:00–24:00. The overlap is computed, never stored.
create table public.plan_availability (
  availability_id bigint generated always as identity primary key,
  plan_id    bigint not null references public.plans (plan_id) on delete cascade,
  user_id    uuid   not null references public.users (user_id) on delete cascade,
  avail_date date   not null,
  start_time time   not null,
  end_time   time   not null,
  created_at timestamptz not null default now(),
  check (start_time < '24:00' and end_time > start_time)
);
create index plan_availability_plan_idx on public.plan_availability (plan_id, avail_date);

-- My own marks, while I'm in the plan and it has no date yet; today or later; no overlaps
create or replace function public.guard_plan_availability()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare p plans%rowtype;
begin
  if current_setting('squadle.internal', true) = 'on' then
    return new;
  end if;
  if new.user_id is distinct from auth.uid() then
    raise exception 'Mark your own free time';
  end if;
  select * into p from plans where plan_id = new.plan_id;
  if not private.is_plan_member(new.plan_id) then
    raise exception 'Only people in the plan can mark when they''re free';
  end if;
  if p.status <> 'active' then raise exception 'This plan was cancelled'; end if;
  if p.plan_date is not null then raise exception 'The host already picked a date'; end if;
  if new.avail_date < private.today_il() then
    raise exception 'Pick today or a later date';
  end if;
  if exists (select 1 from plan_availability a
             where a.plan_id = new.plan_id and a.user_id = new.user_id and a.avail_date = new.avail_date
               and a.availability_id <> coalesce(new.availability_id, -1)
               and a.start_time < new.end_time and a.end_time > new.start_time) then
    raise exception 'That overlaps a time you already marked';
  end if;
  return new;
end;
$$;
create trigger plan_availability_guard
  before insert on public.plan_availability
  for each row execute function public.guard_plan_availability();

-- The host hears once per person (their first mark)
create or replace function public.notify_plan_availability()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from plan_availability
                 where plan_id = new.plan_id and user_id = new.user_id
                   and availability_id < new.availability_id) then
    perform private.notify((select host_id from plans where plan_id = new.plan_id),
                           new.user_id, 'availability_marked', null, new.plan_id);
  end if;
  return new;
end;
$$;
create trigger plan_availability_notify
  after insert on public.plan_availability
  for each row execute function public.notify_plan_availability();

alter table public.plan_availability enable row level security;
revoke all on public.plan_availability from anon, authenticated;
grant select, insert, delete on public.plan_availability to authenticated;
create policy plan_availability_select on public.plan_availability
  for select to authenticated using (private.is_plan_member(plan_id));
create policy plan_availability_insert on public.plan_availability
  for insert to authenticated with check (user_id = auth.uid());
-- Changing a mark = remove it and add another, while marking is open
create policy plan_availability_delete on public.plan_availability
  for delete to authenticated
  using (user_id = auth.uid()
         and exists (select 1 from plans p where p.plan_id = plan_availability.plan_id
                     and p.status = 'active' and p.plan_date is null));

-- =====================================================================
-- LOCATION: suggestions, and an optional poll
-- =====================================================================
-- When the host opened a poll on the suggestions. Null = no poll. Setting the
-- location closes it. Only while the plan has no location.
alter table public.plans add column location_poll_opened_at timestamptz;
grant update (location_poll_opened_at) on public.plans to authenticated;

-- 18 PLAN_LOCATION_SUGGESTIONS
create table public.plan_location_suggestions (
  suggestion_id bigint generated always as identity primary key,
  plan_id       bigint not null references public.plans (plan_id) on delete cascade,
  suggested_by  uuid   not null references public.users (user_id) on delete cascade,
  location      text   not null check (char_length(trim(location)) between 1 and 120),
  created_at    timestamptz not null default now()
);
create unique index plan_location_suggestions_unique
  on public.plan_location_suggestions (plan_id, lower(trim(location)));

-- 19 PLAN_LOCATION_VOTES: one vote per person per poll. A junction
-- (suggestion × person) with a composite key; the plan comes from the
-- suggestion (not stored again, 3NF). "Once per plan" is checked below;
-- changing a vote = remove it and add another (vote_location()).
create table public.plan_location_votes (
  suggestion_id bigint not null references public.plan_location_suggestions (suggestion_id) on delete cascade,
  user_id       uuid   not null references public.users (user_id) on delete cascade,
  voted_at      timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);
create index plan_location_votes_user_idx on public.plan_location_votes (user_id);

create or replace function private.suggestion_plan(p_suggestion_id bigint)
returns bigint language sql stable security definer set search_path = public, private as $$
  select plan_id from plan_location_suggestions where suggestion_id = p_suggestion_id;
$$;
grant execute on function private.suggestion_plan(bigint) to authenticated;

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
  new.location := trim(new.location);
  return new;
end;
$$;
create trigger plan_location_suggestions_guard
  before insert on public.plan_location_suggestions
  for each row execute function public.guard_location_suggestion();

create or replace function public.notify_location_suggestion()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.notify((select host_id from plans where plan_id = new.plan_id),
                         new.suggested_by, 'location_suggested', null, new.plan_id);
  return new;
end;
$$;
create trigger plan_location_suggestions_notify
  after insert on public.plan_location_suggestions
  for each row execute function public.notify_location_suggestion();

create or replace function public.guard_location_vote()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  v_plan bigint := private.suggestion_plan(new.suggestion_id);
  p plans%rowtype;
begin
  if new.user_id is distinct from auth.uid() then raise exception 'Vote as yourself'; end if;
  select * into p from plans where plan_id = v_plan;
  if not private.is_plan_member(v_plan) then raise exception 'Only people in the plan can vote'; end if;
  if p.status <> 'active' or p.location is not null or p.location_poll_opened_at is null then
    raise exception 'The poll is closed';
  end if;
  if exists (select 1 from plan_location_votes v join plan_location_suggestions s using (suggestion_id)
             where s.plan_id = v_plan and v.user_id = new.user_id) then
    raise exception 'You already voted';
  end if;
  return new;
end;
$$;
create trigger plan_location_votes_guard
  before insert on public.plan_location_votes
  for each row execute function public.guard_location_vote();

-- Vote for a suggestion, replacing my vote in that plan's poll
create or replace function public.vote_location(p_suggestion_id bigint)
returns void language plpgsql security invoker set search_path = public, private as $$
begin
  delete from plan_location_votes v using plan_location_suggestions s
   where v.suggestion_id = s.suggestion_id and v.user_id = auth.uid()
     and s.plan_id = private.suggestion_plan(p_suggestion_id);
  insert into plan_location_votes (suggestion_id, user_id) values (p_suggestion_id, auth.uid());
end;
$$;

alter table public.plan_location_suggestions enable row level security;
revoke all on public.plan_location_suggestions from anon, authenticated;
grant select, insert, delete on public.plan_location_suggestions to authenticated;
create policy plan_location_suggestions_select on public.plan_location_suggestions
  for select to authenticated using (private.is_plan_member(plan_id));
create policy plan_location_suggestions_insert on public.plan_location_suggestions
  for insert to authenticated with check (suggested_by = auth.uid());
create policy plan_location_suggestions_delete on public.plan_location_suggestions
  for delete to authenticated using (suggested_by = auth.uid() or private.is_plan_host(plan_id));

alter table public.plan_location_votes enable row level security;
revoke all on public.plan_location_votes from anon, authenticated;
grant select, insert, delete on public.plan_location_votes to authenticated;
create policy plan_location_votes_select on public.plan_location_votes
  for select to authenticated using (private.is_plan_member(private.suggestion_plan(suggestion_id)));
create policy plan_location_votes_insert on public.plan_location_votes
  for insert to authenticated with check (user_id = auth.uid());
create policy plan_location_votes_delete on public.plan_location_votes
  for delete to authenticated using (user_id = auth.uid());

-- Plans: not in the past; cancelled stays cancelled; a poll opens only on a
-- plan without a place and with 2+ suggestions; setting the place closes it.
create or replace function public.guard_plan()
returns trigger language plpgsql security definer set search_path = public, private as $$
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
  elsif new.location_poll_opened_at is not null and old.location_poll_opened_at is null then
    if new.location is not null then raise exception 'The plan already has a place'; end if;
    if (select count(*) from plan_location_suggestions where plan_id = new.plan_id) < 2 then
      raise exception 'A poll needs at least 2 suggestions';
    end if;
    new.location_poll_opened_at := now();
  elsif new.location_poll_opened_at is distinct from old.location_poll_opened_at
        and new.location_poll_opened_at is not null then
    new.location_poll_opened_at := old.location_poll_opened_at;
  end if;
  if new.location is not null then
    new.location_poll_opened_at := null;
  end if;
  return new;
end;
$$;

-- Cancelled → everyone involved hears. New date, time or place → everyone in the
-- plan. A poll opened → everyone in the plan.
create or replace function public.notify_plan_change()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.notify(pp.user_id, new.host_id, 'plan_cancelled', null, new.plan_id)
       from plan_participants pp
      where pp.plan_id = new.plan_id and pp.status in ('confirmed', 'invited', 'requested');
    return new;
  end if;
  if new.plan_date is distinct from old.plan_date
     or new.start_time is distinct from old.start_time
     or new.location is distinct from old.location then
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

revoke execute on function public.vote_location(bigint) from public, anon;
grant execute on function public.vote_location(bigint) to authenticated;
revoke execute on function public.request_to_join(bigint, text) from public, anon;
grant execute on function public.request_to_join(bigint, text) to authenticated;
revoke execute on function private.is_plan_member(bigint, uuid), private.suggestion_plan(bigint) from public, anon;

-- ------------------------------------------------------------- realtime
-- Supabase Realtime sends row changes to signed-in users who may read the row (RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.notifications, public.plans, public.plan_participants,
      public.plan_availability, public.plan_location_suggestions, public.plan_location_votes;
  end if;
end $$;

-- ==== 20261206000009_invitations.sql
-- =====================================================================
-- Squadle — invite someone who isn't on Squadle yet (DECISIONS)
-- A personal join link, shared through the phone's share sheet (Squadle never
-- sends SMS). Whoever registers through it with the invited phone number gets
-- a friend request from the inviter, with any plan invites waiting on it.
-- =====================================================================

-- 20 INVITATIONS: one personal link per person I invite (by phone).
-- The link works for 30 days from created_at ("expired" is computed, not stored).
create table public.invitations (
  invitation_id bigint generated always as identity primary key,
  inviter_id    uuid not null references public.users (user_id) on delete cascade,
  phone         text not null,                                  -- normalized, like USERS.phone
  token         text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at    timestamptz not null default now(),
  used_by       uuid references public.users (user_id) on delete cascade,
  used_at       timestamptz,
  unique (inviter_id, phone),
  check ((used_by is null) = (used_at is null))
);
create index invitations_used_by_idx on public.invitations (used_by);

-- 21 INVITATION_PLANS: plans to invite them to once they join (a junction, composite key)
create table public.invitation_plans (
  invitation_id bigint not null references public.invitations (invitation_id) on delete cascade,
  plan_id       bigint not null references public.plans (plan_id) on delete cascade,
  primary key (invitation_id, plan_id)
);
create index invitation_plans_plan_idx on public.invitation_plans (plan_id);

-- Only the inviter sees their invitations. Rows are written only by the functions below.
alter table public.invitations enable row level security;
alter table public.invitation_plans enable row level security;
revoke all on public.invitations, public.invitation_plans from anon, authenticated;
grant select on public.invitations, public.invitation_plans to authenticated;
create policy invitations_select_own on public.invitations
  for select to authenticated using (inviter_id = auth.uid());
create policy invitation_plans_select_own on public.invitation_plans
  for select to authenticated
  using (exists (select 1 from invitations i
                 where i.invitation_id = invitation_plans.invitation_id and i.inviter_id = auth.uid()));

-- My personal link for this phone number (made, renewed when expired, or reused),
-- optionally also inviting them to one of my plans. Returns the link's token.
create or replace function public.create_invitation(p_phone text, p_plan_id bigint default null)
returns text language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := auth.uid();
  v_phone text := private.normalize_phone(p_phone);
  inv invitations%rowtype;
begin
  if me is null then raise exception 'Log in first'; end if;
  if v_phone is null then raise exception 'Enter a full phone number, like 050-123-4567'; end if;
  if exists (select 1 from users where phone = v_phone) then
    raise exception 'They''re already on Squadle';
  end if;
  if p_plan_id is not null and not private.is_plan_host(p_plan_id, me) then
    raise exception 'Only the host can invite people';
  end if;
  if p_plan_id is not null and (select status from plans where plan_id = p_plan_id) <> 'active' then
    raise exception 'This plan was cancelled';
  end if;

  select * into inv from invitations where inviter_id = me and phone = v_phone;
  if not found then
    insert into invitations (inviter_id, phone) values (me, v_phone) returning * into inv;
  elsif inv.used_by is null and inv.created_at < now() - interval '30 days' then
    update invitations set token = replace(gen_random_uuid()::text, '-', ''), created_at = now()
     where invitation_id = inv.invitation_id returning * into inv;
  end if;

  if p_plan_id is not null then
    insert into invitation_plans (invitation_id, plan_id) values (inv.invitation_id, p_plan_id)
    on conflict do nothing;
  end if;
  return inv.token;
end;
$$;

-- What a guest sees on the invite page: the inviter's first name and photo,
-- and the titles of the active plans they're invited to. Valid links only.
create or replace function public.invitation_preview(p_token text)
returns table (first_name text, avatar_url text, plan_titles text[])
language sql stable security definer set search_path = public, private as $$
  select u.first_name, u.avatar_url,
         array(select p.title from invitation_plans ip join plans p using (plan_id)
                where ip.invitation_id = i.invitation_id and p.status = 'active'
                  and p.host_id = i.inviter_id
                order by p.plan_id)
    from invitations i join users u on u.user_id = i.inviter_id
   where i.token = p_token and i.used_by is null
     and i.created_at >= now() - interval '30 days';
$$;

-- On sign-up through a link: if the new account's phone is the invited number,
-- the inviter's friend request goes out, with the plan invites waiting on it.
-- Never stops the sign-up.
create or replace function private.accept_invitation(p_token text, p_user uuid, p_phone text)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  inv invitations%rowtype;
  v_fid bigint;
begin
  select * into inv from invitations
   where token = p_token and used_by is null
     and created_at >= now() - interval '30 days' and phone = p_phone
   for update;
  if not found then return; end if;

  update invitations set used_by = p_user, used_at = now() where invitation_id = inv.invitation_id;
  insert into friendships (requester_id, addressee_id) values (inv.inviter_id, p_user)
  returning friendship_id into v_fid;
  perform set_config('squadle.internal', 'on', true);
  insert into pending_plan_invites (friendship_id, plan_id)
    select v_fid, ip.plan_id from invitation_plans ip join plans p using (plan_id)
     where ip.invitation_id = inv.invitation_id and p.status = 'active' and p.host_id = inv.inviter_id;
  perform set_config('squadle.internal', 'off', true);
exception when others then
  perform set_config('squadle.internal', 'off', true);
  raise warning 'Invitation not applied: %', sqlerrm;
end;
$$;

-- Sign-up: one USERS row per auth account, from the sign-up form's metadata
-- (now also applying an invitation link, metadata "invite").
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
  if coalesce(meta->>'invite', '') <> '' then
    perform private.accept_invitation(meta->>'invite', new.id, v_phone);
  end if;
  return new;
end;
$$;

revoke execute on function public.create_invitation(text, bigint) from public, anon;
grant execute on function public.create_invitation(text, bigint) to authenticated;
revoke execute on function public.invitation_preview(text) from public;
grant execute on function public.invitation_preview(text) to anon, authenticated;
revoke execute on function private.accept_invitation(text, uuid, text) from public, anon, authenticated;

-- ==== 20261206000010_table_comments.sql
-- =====================================================================
-- Squadle — a one-line description on every table, read by docs/schema.json
-- (supabase/schema-json.sh) for the ERD page planned for later (DECISIONS: Later)
-- =====================================================================
comment on table public.users                      is 'People on Squadle: name, unique email and phone, photo. One row per auth account.';
comment on table public.friendships                is 'A friend request between two people and its answer (pending, accepted, declined).';
comment on table public.friend_groups              is 'A private list of friends owned by one person (e.g. "Close Friends"). Members don''t see it.';
comment on table public.friend_group_members       is 'Who is on each private Friend Group list.';
comment on table public.free_slots                 is 'A time window when someone is free, shown on friends'' calendars.';
comment on table public.free_slot_visible_groups   is 'For a free slot shown to chosen people: the Friend Groups who see it.';
comment on table public.free_slot_visible_friends  is 'For a free slot shown to chosen people: the friends who see it.';
comment on table public.plans                      is 'A plan (meetup): title, and optionally date, time and place. Created by its host.';
comment on table public.plan_visible_groups        is 'For a plan shown to chosen people: the Friend Groups who see it.';
comment on table public.plan_visible_friends       is 'For a plan shown to chosen people: the friends who see it.';
comment on table public.plan_participants          is 'Each person''s place in a plan: invited, asking to join (with a message), going, declined, rejected or left.';
comment on table public.plan_photos                is 'Photos in a plan''s album, added by the people who went.';
comment on table public.plan_notes                 is 'Shared notes in a plan''s album.';
comment on table public.notifications              is 'In-app notifications (the bell), written by database triggers.';
comment on table public.pending_plan_invites       is 'A plan invite waiting for a friend request to be accepted.';
comment on table public.plan_availability          is '"Find a time": when someone in a plan is free for it. The overlap is computed, not stored.';
comment on table public.plan_location_suggestions  is 'Places suggested for a plan by the people in it.';
comment on table public.plan_location_votes        is 'Votes in a plan''s location poll: one per person per plan.';
comment on table public.invitations                is 'A personal link inviting someone not on Squadle yet, by phone number. Valid 30 days.';
comment on table public.invitation_plans           is 'Plans to invite someone to once they join through an invitation link.';

insert into supabase_migrations.schema_migrations (version, name) values
  ('20261206000007', 'plan_invites_with_friend_request'), ('20261206000008', 'plan_details'),
  ('20261206000009', 'invitations'), ('20261206000010', 'table_comments')
on conflict do nothing;
commit;
