-- =====================================================================
-- Squadle — search friends by phone number too (F3)
-- Like email, a phone matches only in full (no partial numbers), so the
-- search can't be used to scan through phone numbers. The number is
-- returned only when it is what was searched for.
-- Israeli formats are treated as the same number:
--   050-123-4567 · 0501234567 · +972 50 123 4567 · 972501234567
-- =====================================================================

create or replace function private.normalize_phone(p text)
returns text language sql immutable as $$
  select case
    when d is null or length(d) < 9 then null
    when d like '972%' then '0' || substr(d, 4)
    else d
  end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') as d) x;
$$;

grant execute on function private.normalize_phone(text) to authenticated;

create index users_phone_normalized_idx on public.users (private.normalize_phone(phone));

-- The return columns change (phone added), so the function is recreated
drop function public.search_users(text);

create function public.search_users(p_query text)
returns table (
  user_id       uuid,
  first_name    text,
  last_name     text,
  email         text,
  phone         text,
  avatar_url    text,
  relation      text,
  friendship_id bigint
)
language sql stable security definer set search_path = public, private as $$
  with q as (
    select lower(trim(p_query)) as text,
           -- only treat the query as a phone number when it looks like one
           case when trim(p_query) ~ '^[+(\d][\d\s()-]*$' then private.normalize_phone(p_query) end as phone
  )
  select u.user_id, u.first_name, u.last_name,
         case when u.email = q.text then u.email end,
         case when q.phone is not null and private.normalize_phone(u.phone) = q.phone then u.phone end,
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
         or (q.phone is not null and private.normalize_phone(u.phone) = q.phone)
         or (q.phone is null
             and (u.first_name || ' ' || u.last_name) ilike
                 '%' || replace(replace(replace(q.text, '\', '\\'), '%', '\%'), '_', '\_') || '%'))
  order by (u.email = q.text or private.normalize_phone(u.phone) = q.phone) desc nulls last,
           u.first_name, u.last_name
  limit 20;
$$;

revoke execute on function public.search_users(text) from public, anon;
grant  execute on function public.search_users(text) to authenticated;
