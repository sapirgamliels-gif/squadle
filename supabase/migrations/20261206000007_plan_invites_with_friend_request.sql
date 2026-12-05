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
