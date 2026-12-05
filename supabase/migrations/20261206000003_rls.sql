-- =====================================================================
-- Squadle — Row Level Security and column privileges
-- =====================================================================

alter table public.users                     enable row level security;
alter table public.friendships               enable row level security;
alter table public.friend_groups             enable row level security;
alter table public.friend_group_members      enable row level security;
alter table public.free_slots                enable row level security;
alter table public.free_slot_visible_groups  enable row level security;
alter table public.free_slot_visible_friends enable row level security;
alter table public.plans                     enable row level security;
alter table public.plan_visible_groups       enable row level security;
alter table public.plan_visible_friends      enable row level security;
alter table public.plan_participants         enable row level security;
alter table public.join_suggestions          enable row level security;
alter table public.plan_photos               enable row level security;
alter table public.plan_notes                enable row level security;
alter table public.notifications             enable row level security;

-- Guests get nothing from the tables
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------- USERS
-- Others' names and photos only (email and phone stay private: my own come
-- from my_profile()). Rows: people I'm connected to (private.can_see_user).
revoke all on public.users from authenticated;
grant select (user_id, first_name, last_name, avatar_url, created_at) on public.users to authenticated;
grant update (first_name, last_name, phone, avatar_url) on public.users to authenticated;
create policy users_select on public.users
  for select to authenticated using (private.can_see_user(user_id));
create policy users_update_self on public.users
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------- FRIENDSHIPS
create policy friendships_select on public.friendships
  for select to authenticated using (auth.uid() in (requester_id, addressee_id));
create policy friendships_insert on public.friendships
  for insert to authenticated with check (requester_id = auth.uid() and status = 'pending');
create policy friendships_update on public.friendships
  for update to authenticated
  using (auth.uid() in (requester_id, addressee_id))
  with check (auth.uid() in (requester_id, addressee_id));
-- Cancel a request I sent, or end a friendship
create policy friendships_delete on public.friendships
  for delete to authenticated using (auth.uid() in (requester_id, addressee_id));
revoke update on public.friendships from authenticated;
grant update (status) on public.friendships to authenticated;

-- ------------------------------------------- FRIEND GROUPS: the owner only
create policy friend_groups_owner on public.friend_groups
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
revoke update on public.friend_groups from authenticated;
grant update (name) on public.friend_groups to authenticated;

create policy friend_group_members_owner on public.friend_group_members
  for all to authenticated
  using (exists (select 1 from friend_groups g where g.group_id = friend_group_members.group_id and g.owner_id = auth.uid()))
  with check (exists (select 1 from friend_groups g where g.group_id = friend_group_members.group_id and g.owner_id = auth.uid()));
revoke update on public.friend_group_members from authenticated;

-- ----------------------------------------------------------- FREE SLOTS
create policy free_slots_select on public.free_slots
  for select to authenticated using (owner_id = auth.uid() or private.can_see_slot(slot_id));
create policy free_slots_insert on public.free_slots
  for insert to authenticated with check (owner_id = auth.uid());
create policy free_slots_update on public.free_slots
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy free_slots_delete on public.free_slots
  for delete to authenticated using (owner_id = auth.uid());
revoke update on public.free_slots from authenticated;
grant update (slot_date, start_time, end_time, note, visibility) on public.free_slots to authenticated;

-- The audience of a slot is seen only by its owner
create policy free_slot_visible_groups_owner on public.free_slot_visible_groups
  for all to authenticated
  using (exists (select 1 from free_slots s where s.slot_id = free_slot_visible_groups.slot_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from free_slots s where s.slot_id = free_slot_visible_groups.slot_id and s.owner_id = auth.uid()));
create policy free_slot_visible_friends_owner on public.free_slot_visible_friends
  for all to authenticated
  using (exists (select 1 from free_slots s where s.slot_id = free_slot_visible_friends.slot_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from free_slots s where s.slot_id = free_slot_visible_friends.slot_id and s.owner_id = auth.uid()));
revoke update on public.free_slot_visible_groups, public.free_slot_visible_friends from authenticated;

-- ---------------------------------------------------------------- PLANS
create policy plans_select on public.plans
  for select to authenticated using (host_id = auth.uid() or private.can_see_plan(plan_id));
create policy plans_insert on public.plans
  for insert to authenticated with check (host_id = auth.uid() and status = 'active');
-- Only the host edits or cancels (no deleting: cancelled plans stay for their participants)
create policy plans_update on public.plans
  for update to authenticated using (host_id = auth.uid()) with check (host_id = auth.uid());
revoke update, delete on public.plans from authenticated;
grant update (title, plan_date, start_time, location, visibility, status) on public.plans to authenticated;

-- The audience of a plan is seen only by its host
create policy plan_visible_groups_host on public.plan_visible_groups
  for all to authenticated
  using (private.is_plan_host(plan_id)) with check (private.is_plan_host(plan_id));
create policy plan_visible_friends_host on public.plan_visible_friends
  for all to authenticated
  using (private.is_plan_host(plan_id)) with check (private.is_plan_host(plan_id));
revoke update on public.plan_visible_groups, public.plan_visible_friends from authenticated;

-- ---------------------------------------------------- PLAN PARTICIPANTS
-- Confirmed participants: anyone who can see the plan. Pending invites and
-- requests: the host (and the person themselves). Moves are checked by the
-- guard_participation trigger.
create policy plan_participants_select on public.plan_participants
  for select to authenticated
  using (user_id = auth.uid()
         or private.is_plan_host(plan_id)
         or (status = 'confirmed' and private.can_see_plan(plan_id)));
create policy plan_participants_insert on public.plan_participants
  for insert to authenticated
  with check (user_id = auth.uid() or private.is_plan_host(plan_id));
create policy plan_participants_update on public.plan_participants
  for update to authenticated
  using (user_id = auth.uid() or private.is_plan_host(plan_id))
  with check (user_id = auth.uid() or private.is_plan_host(plan_id));
revoke update, delete on public.plan_participants from authenticated;
grant update (status) on public.plan_participants to authenticated;

-- ----------------------------------------------------- JOIN SUGGESTIONS
create policy join_suggestions_select on public.join_suggestions
  for select to authenticated
  using (exists (select 1 from plan_participants pp
                 where pp.participation_id = join_suggestions.participation_id
                   and (pp.user_id = auth.uid() or private.is_plan_host(pp.plan_id))));
create policy join_suggestions_own on public.join_suggestions
  for insert to authenticated
  with check (exists (select 1 from plan_participants pp
                      where pp.participation_id = join_suggestions.participation_id and pp.user_id = auth.uid()));
create policy join_suggestions_delete_own on public.join_suggestions
  for delete to authenticated
  using (exists (select 1 from plan_participants pp
                 where pp.participation_id = join_suggestions.participation_id and pp.user_id = auth.uid()));
revoke update on public.join_suggestions from authenticated;

-- ---------------------------------------------------------------- ALBUM
create policy plan_photos_select on public.plan_photos
  for select to authenticated using (private.is_confirmed(plan_id));
create policy plan_photos_insert on public.plan_photos
  for insert to authenticated with check (uploaded_by = auth.uid());
create policy plan_photos_delete on public.plan_photos
  for delete to authenticated using (uploaded_by = auth.uid() or private.is_plan_host(plan_id));
revoke update on public.plan_photos from authenticated;
grant update (caption) on public.plan_photos to authenticated;
create policy plan_photos_update on public.plan_photos
  for update to authenticated using (uploaded_by = auth.uid()) with check (uploaded_by = auth.uid());

create policy plan_notes_select on public.plan_notes
  for select to authenticated using (private.is_confirmed(plan_id));
create policy plan_notes_insert on public.plan_notes
  for insert to authenticated with check (author_id = auth.uid());
create policy plan_notes_delete on public.plan_notes
  for delete to authenticated using (author_id = auth.uid() or private.is_plan_host(plan_id));
revoke update on public.plan_notes from authenticated;

-- -------------------------------------------------------- NOTIFICATIONS
-- Written only by triggers. The recipient reads them, marks them read, and clears them.
create policy notifications_select on public.notifications
  for select to authenticated using (recipient_id = auth.uid());
create policy notifications_update on public.notifications
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy notifications_delete on public.notifications
  for delete to authenticated using (recipient_id = auth.uid());
revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- The private helpers aren't for guests
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
