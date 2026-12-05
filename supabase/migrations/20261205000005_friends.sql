-- =====================================================================
-- Squadle — stage 2: friends (F3–F6)
-- =====================================================================

-- ---------------------------------------------------------------------
-- F3: search people by name, or by exact email.
-- Returns each person's relationship to the caller:
--   none · friends · sent (I asked them) · received (they asked me)
-- A request I declined shows as "none" to me, so I can still add them later.
-- A request they declined keeps showing as "sent" to me, so I can't spam it.
-- The email is returned only when it is what was searched for.
-- ---------------------------------------------------------------------
create or replace function public.search_users(p_query text)
returns table (
  user_id      uuid,
  first_name   text,
  last_name    text,
  email        text,
  avatar_url   text,
  relation     text,
  friendship_id bigint
)
language sql stable security definer set search_path = public, private as $$
  with q as (select lower(trim(p_query)) as text)
  select u.user_id, u.first_name, u.last_name,
         case when u.email = q.text then u.email end,
         u.avatar_url,
         case
           when f.status = 'accepted' then 'friends'
           when f.requester_id = auth.uid() and f.status in ('pending', 'rejected') then 'sent'
           when f.addressee_id = auth.uid() and f.status = 'pending' then 'received'
           else 'none'
         end,
         f.friendship_id
  from users u
  cross join q
  left join friendships f
    on least(f.requester_id, f.addressee_id) = least(u.user_id, auth.uid())
   and greatest(f.requester_id, f.addressee_id) = greatest(u.user_id, auth.uid())
  where auth.uid() is not null
    and u.user_id <> auth.uid()
    and length(q.text) >= 2
    and (u.email = q.text
         or (u.first_name || ' ' || u.last_name) ilike '%' || replace(replace(replace(q.text, '\', '\\'), '%', '\%'), '_', '\_') || '%')
  order by (u.email = q.text) desc, u.first_name, u.last_name
  limit 20;
$$;

-- ---------------------------------------------------------------------
-- F3/F4: send a friend request, handling every existing state in one place.
-- Returns: sent · already_sent · friends
--   • they already asked me → accept it (we're friends now)
--   • I declined them before → start over with a fresh request from me
-- ---------------------------------------------------------------------
create or replace function public.send_friend_request(p_user_id uuid)
returns text
language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := auth.uid();
  f  friendships%rowtype;
begin
  if me is null then
    raise exception 'Log in first';
  end if;
  if p_user_id = me then
    raise exception 'You can''t add yourself';
  end if;
  if not exists (select 1 from users where user_id = p_user_id) then
    raise exception 'We couldn''t find that person';
  end if;

  select * into f from friendships
  where least(requester_id, addressee_id) = least(me, p_user_id)
    and greatest(requester_id, addressee_id) = greatest(me, p_user_id)
  for update;

  if not found then
    insert into friendships (requester_id, addressee_id) values (me, p_user_id);
    return 'sent';
  end if;

  if f.status = 'accepted' then
    return 'friends';
  end if;

  if f.requester_id = me then
    return 'already_sent';            -- pending, or they declined: don't resend
  end if;

  if f.status = 'pending' then        -- they asked me first
    update friendships set status = 'accepted' where friendship_id = f.friendship_id;
    return 'friends';
  end if;

  -- I declined them before and changed my mind
  delete from friendships where friendship_id = f.friendship_id;
  insert into friendships (requester_id, addressee_id) values (me, p_user_id);
  return 'sent';
end;
$$;

-- ---------------------------------------------------------------------
-- F6: invite link preview. Guests opening /invite/<id> see who invited them,
-- with nothing more than a first name and photo.
-- ---------------------------------------------------------------------
create or replace function public.invite_preview(p_user_id uuid)
returns table (user_id uuid, first_name text, avatar_url text)
language sql stable security definer set search_path = public, private as $$
  select user_id, first_name, avatar_url from users where user_id = p_user_id;
$$;

revoke execute on function public.search_users(text)        from public, anon;
revoke execute on function public.send_friend_request(uuid) from public, anon;
revoke execute on function public.invite_preview(uuid)      from public;
grant  execute on function public.search_users(text)        to authenticated;
grant  execute on function public.send_friend_request(uuid) to authenticated;
grant  execute on function public.invite_preview(uuid)      to anon, authenticated;
