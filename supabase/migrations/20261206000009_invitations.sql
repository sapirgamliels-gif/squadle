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
