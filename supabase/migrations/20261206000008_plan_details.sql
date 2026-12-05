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
