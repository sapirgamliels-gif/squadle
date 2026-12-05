-- =====================================================================
-- Squadle — stage 3: groups (F7–F10)
-- =====================================================================

-- ---------------------------------------------------------------------
-- F8: join link. Each group gets a random token for its link, so a link
-- can't be guessed from the (sequential) group id. An admin can reset it,
-- which turns off the old link. Addition to the DSD: FRIEND_GROUPS.invite_token.
-- ---------------------------------------------------------------------
alter table public.friend_groups
  add column invite_token uuid not null default gen_random_uuid() unique;

-- Only admins see the token (through group_invite_token below). Members
-- can read every other column, and admins can edit only the group details.
revoke select, insert, update on public.friend_groups from authenticated, anon;
grant select (group_id, name, description, image_url, created_by, created_at)
  on public.friend_groups to authenticated;
grant insert (name, description, image_url, created_by) on public.friend_groups to authenticated;
grant update (name, description, image_url) on public.friend_groups to authenticated;

-- An admin changes a member's role, nothing else in the row
revoke update on public.group_members from authenticated, anon;
grant update (role) on public.group_members to authenticated;

-- ---------------------------------------------------------------------
-- DSD: every group has at least one member. When the last one leaves,
-- the group goes too.
-- ---------------------------------------------------------------------
create or replace function public.delete_empty_group()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from group_members where group_id = old.group_id) then
    delete from friend_groups where group_id = old.group_id;
  end if;
  return old;
end;
$$;

create trigger on_group_member_left_delete_empty
  after delete on public.group_members
  for each row execute function public.delete_empty_group();

-- ---------------------------------------------------------------------
-- F8: the admin's join link token
-- ---------------------------------------------------------------------
create or replace function public.group_invite_token(p_group_id bigint)
returns uuid
language plpgsql stable security definer set search_path = public, private as $$
declare
  t uuid;
begin
  if not is_group_admin(p_group_id) then
    raise exception 'Only group admins can share the join link';
  end if;
  select invite_token into t from friend_groups where group_id = p_group_id;
  return t;
end;
$$;

create or replace function public.reset_group_invite(p_group_id bigint)
returns uuid
language plpgsql security definer set search_path = public, private as $$
declare
  t uuid;
begin
  if not is_group_admin(p_group_id) then
    raise exception 'Only group admins can reset the join link';
  end if;
  update friend_groups set invite_token = gen_random_uuid()
  where group_id = p_group_id
  returning invite_token into t;
  return t;
end;
$$;

-- ---------------------------------------------------------------------
-- F8: what someone sees when they open a join link. Guests see the group's
-- name, photo and size, and nothing about who is in it.
-- ---------------------------------------------------------------------
create or replace function public.group_invite_preview(p_token uuid)
returns table (group_id bigint, name text, image_url text, member_count bigint, is_member boolean)
language sql stable security definer set search_path = public, private as $$
  select g.group_id, g.name, g.image_url,
         (select count(*) from group_members m where m.group_id = g.group_id),
         auth.uid() is not null and is_group_member(g.group_id, auth.uid())
  from friend_groups g
  where g.invite_token = p_token;
$$;

-- F8: join through the link. Joining twice is fine and changes nothing.
create or replace function public.join_group(p_token uuid)
returns bigint
language plpgsql security definer set search_path = public, private as $$
declare
  g bigint;
begin
  if auth.uid() is null then
    raise exception 'Log in first';
  end if;
  select group_id into g from friend_groups where invite_token = p_token;
  if g is null then
    raise exception 'This join link doesn''t work anymore';
  end if;
  insert into group_members (group_id, user_id) values (g, auth.uid())
  on conflict (group_id, user_id) do nothing;
  return g;
end;
$$;

revoke execute on function public.group_invite_token(bigint)  from public, anon;
revoke execute on function public.reset_group_invite(bigint)  from public, anon;
revoke execute on function public.group_invite_preview(uuid)  from public;
revoke execute on function public.join_group(uuid)            from public, anon;
grant  execute on function public.group_invite_token(bigint)  to authenticated;
grant  execute on function public.reset_group_invite(bigint)  to authenticated;
grant  execute on function public.group_invite_preview(uuid)  to anon, authenticated;
grant  execute on function public.join_group(uuid)            to authenticated;

-- ---------------------------------------------------------------------
-- F7: create a group. Done in a function so the new group's id comes back
-- even though only members can see a group (the creator becomes one in the
-- on_group_created trigger, after the row is written).
-- Only members see a group: the creator stops seeing it after leaving.
-- ---------------------------------------------------------------------
create or replace function public.create_group(p_name text, p_description text default null, p_image_url text default null)
returns bigint
language plpgsql security definer set search_path = public, private as $$
declare
  g bigint;
begin
  if auth.uid() is null then
    raise exception 'Log in first';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Give the group a name';
  end if;
  insert into friend_groups (name, description, image_url, created_by)
  values (trim(p_name), nullif(trim(p_description), ''), p_image_url, auth.uid())
  returning group_id into g;
  return g;
end;
$$;

revoke execute on function public.create_group(text, text, text) from public, anon;
grant  execute on function public.create_group(text, text, text) to authenticated;

drop policy groups_select on public.friend_groups;
create policy groups_select on public.friend_groups
  for select to authenticated using (private.is_group_member(group_id));
