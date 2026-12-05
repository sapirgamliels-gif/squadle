-- =====================================================================
-- Squadle — Row Level Security
-- טבלת ההרשאות מסעיף 2 באפיון, נאכפת בבסיס הנתונים.
-- =====================================================================

alter table public.users                enable row level security;
alter table public.friendships          enable row level security;
alter table public.friend_groups        enable row level security;
alter table public.group_members        enable row level security;
alter table public.coordinations        enable row level security;
alter table public.availabilities       enable row level security;
alter table public.open_slots           enable row level security;
alter table public.slot_visible_groups  enable row level security;
alter table public.slot_visible_users   enable row level security;
alter table public.slot_requests        enable row level security;
alter table public.meetings             enable row level security;
alter table public.meeting_participants enable row level security;
alter table public.photos               enable row level security;

-- ---------------------------------------------------------------- USERS
-- כל משתמש רשום יכול למצוא משתמשים אחרים (חיפוש לפי שם/אימייל, F3).
create policy users_select on public.users
  for select to authenticated using (true);
create policy users_update_self on public.users
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------- FRIENDSHIPS
create policy friendships_select on public.friendships
  for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));
create policy friendships_insert on public.friendships
  for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');
create policy friendships_update on public.friendships
  for update to authenticated
  using (auth.uid() in (requester_id, addressee_id))
  with check (auth.uid() in (requester_id, addressee_id));
-- ביטול בקשה יוצאת או הסרת חבר (F5)
create policy friendships_delete on public.friendships
  for delete to authenticated
  using (auth.uid() in (requester_id, addressee_id));

-- -------------------------------------------------------- FRIEND_GROUPS
create policy groups_select on public.friend_groups
  for select to authenticated
  using (private.is_group_member(group_id) or created_by = auth.uid());
create policy groups_insert on public.friend_groups
  for insert to authenticated with check (created_by = auth.uid());
create policy groups_update on public.friend_groups
  for update to authenticated using (private.is_group_admin(group_id)) with check (private.is_group_admin(group_id));
create policy groups_delete on public.friend_groups
  for delete to authenticated using (private.is_group_admin(group_id));

-- -------------------------------------------------------- GROUP_MEMBERS
create policy members_select on public.group_members
  for select to authenticated using (private.is_group_member(group_id));
-- מנהל מוסיף חבר מתוך רשימת החברים שלו (F8). הצטרפות בקישור — דרך פונקציה בשלב 3.
create policy members_insert on public.group_members
  for insert to authenticated
  with check (private.is_group_admin(group_id) and private.are_friends(auth.uid(), user_id));
-- מינוי מנהלים
create policy members_update on public.group_members
  for update to authenticated using (private.is_group_admin(group_id)) with check (private.is_group_admin(group_id));
-- יציאה מקבוצה (עצמי) או הסרה על ידי מנהל (F10)
create policy members_delete on public.group_members
  for delete to authenticated
  using (user_id = auth.uid() or private.is_group_admin(group_id));

-- -------------------------------------------------------- COORDINATIONS
create policy coordinations_select on public.coordinations
  for select to authenticated using (private.is_group_member(group_id));
create policy coordinations_insert on public.coordinations
  for insert to authenticated
  with check (created_by = auth.uid() and private.is_group_member(group_id) and status = 'open' and meeting_id is null);
-- רק המארגן או מנהל הקבוצה עורכים וסוגרים תיאום
create policy coordinations_update on public.coordinations
  for update to authenticated
  using (created_by = auth.uid() or private.is_group_admin(group_id))
  with check (created_by = auth.uid() or private.is_group_admin(group_id));

-- ------------------------------------------------------- AVAILABILITIES
create policy availabilities_select on public.availabilities
  for select to authenticated
  using (exists (select 1 from coordinations c
                 where c.coordination_id = availabilities.coordination_id
                   and private.is_group_member(c.group_id)));
create policy availabilities_insert on public.availabilities
  for insert to authenticated with check (user_id = auth.uid());
create policy availabilities_delete on public.availabilities
  for delete to authenticated using (user_id = auth.uid());

-- ----------------------------------------------------------- OPEN_SLOTS
create policy slots_select on public.open_slots
  for select to authenticated
  using (owner_id = auth.uid()
         or private.can_see_slot(slot_id)
         -- מי שביקש את החלון ממשיך לראות אותו גם אחרי שנתפס/בוטל
         or private.has_requested_slot(slot_id));
create policy slots_insert on public.open_slots
  for insert to authenticated with check (owner_id = auth.uid() and status = 'open');
create policy slots_update on public.open_slots
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy slots_delete on public.open_slots
  for delete to authenticated using (owner_id = auth.uid());

-- ---------------------------------------- SLOT_VISIBLE_GROUPS / _USERS
-- את רשימת הנבחרים רואה רק בעל החלון
create policy svg_owner on public.slot_visible_groups
  for all to authenticated
  using (private.is_slot_owner(slot_id))
  with check (private.is_slot_owner(slot_id)
              and private.is_group_member(group_id));
create policy svu_owner on public.slot_visible_users
  for all to authenticated
  using (private.is_slot_owner(slot_id))
  with check (private.is_slot_owner(slot_id)
              and (private.are_friends(auth.uid(), user_id) or private.share_a_group(auth.uid(), user_id)));

-- -------------------------------------------------------- SLOT_REQUESTS
create policy requests_select on public.slot_requests
  for select to authenticated
  using (requester_id = auth.uid()
         or private.is_slot_owner(slot_id));
create policy requests_insert on public.slot_requests
  for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending' and meeting_id is null);
-- מעברי הסטטוס המותרים נאכפים בטריגר guard_slot_request
create policy requests_update on public.slot_requests
  for update to authenticated
  using (requester_id = auth.uid()
         or private.is_slot_owner(slot_id))
  with check (requester_id = auth.uid()
         or private.is_slot_owner(slot_id));

-- ------------------------------------------------------------- MEETINGS
create policy meetings_select on public.meetings
  for select to authenticated using (private.can_see_meeting(meeting_id));
-- יצירה ישירה (F22 "מפגש ידני") רק לחבר בקבוצה; מפגשים מתיאום/מבקשה נוצרים בפונקציות
create policy meetings_insert on public.meetings
  for insert to authenticated
  with check (created_by = auth.uid() and group_id is not null and private.is_group_member(group_id));
-- עריכה וביטול רק על ידי היוצר (F24)
create policy meetings_update on public.meetings
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());

-- ------------------------------------------------- MEETING_PARTICIPANTS
create policy participants_select on public.meeting_participants
  for select to authenticated using (private.can_see_meeting(meeting_id));
create policy participants_insert on public.meeting_participants
  for insert to authenticated
  with check (exists (select 1 from meetings m where m.meeting_id = meeting_participants.meeting_id
                                              and m.created_by = auth.uid())
              and (exists (select 1 from meetings m where m.meeting_id = meeting_participants.meeting_id
                                                    and m.group_id is not null
                                                    and private.is_group_member(m.group_id, meeting_participants.user_id))));
-- כל משתתף מעדכן רק את אישור ההגעה של עצמו (F23)
create policy participants_update on public.meeting_participants
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy participants_delete on public.meeting_participants
  for delete to authenticated
  using (exists (select 1 from meetings m where m.meeting_id = meeting_participants.meeting_id
                                          and m.created_by = auth.uid()));

-- --------------------------------------------------------------- PHOTOS
create policy photos_select on public.photos
  for select to authenticated using (private.can_see_meeting(meeting_id));
create policy photos_insert on public.photos
  for insert to authenticated with check (uploaded_by = auth.uid());
-- מוחקים רק מי שהעלה או מנהל הקבוצה
create policy photos_delete on public.photos
  for delete to authenticated
  using (uploaded_by = auth.uid()
         or exists (select 1 from meetings m where m.meeting_id = photos.meeting_id
                                             and m.group_id is not null and private.is_group_admin(m.group_id)));

-- פונקציות העזר לא נחשפות לאורחים
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
