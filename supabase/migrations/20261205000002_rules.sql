-- =====================================================================
-- Squadle — פונקציות עזר וכללים עסקיים (סעיף 6 באפיון)
-- "כל כלל נאכף בצד השרת ובבסיס הנתונים, לא רק במסך."
-- =====================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- פונקציות עזר להרשאות, בסכמה private שלא נחשפת ב-API (אחרת כל משתמש
-- היה יכול לשאול, למשל, are_friends על שני אנשים אחרים). SECURITY DEFINER כדי שמדיניות RLS תוכל להשתמש
-- בהן בלי רקורסיה (טבלה שבודקת את עצמה).
-- ---------------------------------------------------------------------
create or replace function private.is_group_member(p_group_id bigint, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from group_members where group_id = p_group_id and user_id = p_user_id);
$$;

create or replace function private.is_group_admin(p_group_id bigint, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from group_members
                 where group_id = p_group_id and user_id = p_user_id and role = 'admin');
$$;

create or replace function private.are_friends(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from friendships
                 where status = 'accepted'
                   and least(requester_id, addressee_id)    = least(p_a, p_b)
                   and greatest(requester_id, addressee_id) = greatest(p_a, p_b));
$$;

-- האם שני משתמשים חולקים קבוצה (משמש לנראות פרופילים)
create or replace function private.share_a_group(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from group_members m1
                 join group_members m2 on m2.group_id = m1.group_id
                 where m1.user_id = p_a and m2.user_id = p_b);
$$;

-- מי רואה חלון פנוי (סעיף 6): חלון פתוח, ואחד מאלה מתקיים —
--   • נראות "כל החברים" והצופה חבר מאושר של בעל החלון;
--   • נראות מותאמת והצופה חבר באחת הקבוצות שנבחרו (גם בלי חברות);
--   • נראות מותאמת והצופה נבחר אישית.
create or replace function private.can_see_slot(p_slot_id bigint, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (
    select 1 from open_slots s
    where s.slot_id = p_slot_id
      and s.status = 'open'
      and s.owner_id <> p_user_id
      and (
        (s.visibility = 'all_friends' and are_friends(s.owner_id, p_user_id))
        or (s.visibility = 'custom' and (
              exists (select 1 from slot_visible_users v
                      where v.slot_id = s.slot_id and v.user_id = p_user_id)
           or exists (select 1 from slot_visible_groups g
                      join group_members m on m.group_id = g.group_id
                      where g.slot_id = s.slot_id and m.user_id = p_user_id)))
      )
  );
$$;

create or replace function private.can_see_meeting(p_meeting_id bigint, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (
    select 1 from meetings mt
    where mt.meeting_id = p_meeting_id
      and (mt.created_by = p_user_id
           or exists (select 1 from meeting_participants p
                      where p.meeting_id = mt.meeting_id and p.user_id = p_user_id)
           or (mt.group_id is not null and is_group_member(mt.group_id, p_user_id)))
  );
$$;

-- בעלות על חלון / בקשה קיימת. מונע רקורסיה בין המדיניות של open_slots ו-slot_requests.
create or replace function private.is_slot_owner(p_slot_id bigint, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from open_slots where slot_id = p_slot_id and owner_id = p_user_id);
$$;

create or replace function private.has_requested_slot(p_slot_id bigint, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from slot_requests where slot_id = p_slot_id and requester_id = p_user_id);
$$;

-- מפגש "התקיים": תאריכו עבר ולא בוטל (F25). מחושב, כדי שלא יהיה תלוי ב-cron.
create or replace function private.meeting_has_happened(p_meeting_id bigint)
returns boolean language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from meetings
                 where meeting_id = p_meeting_id
                   and status <> 'cancelled'
                   and (status = 'happened'
                        or meeting_date < (now() at time zone 'Asia/Jerusalem')::date
                        or (meeting_date = (now() at time zone 'Asia/Jerusalem')::date
                            and coalesce(start_time, '23:59') <= (now() at time zone 'Asia/Jerusalem')::time)));
$$;

create or replace function private.today_il()
returns date language sql stable as $$
  select (now() at time zone 'Asia/Jerusalem')::date;
$$;

-- ---------------------------------------------------------------------
-- הרשמה: יצירת שורה ב-USERS לכל משתמש חדש ב-auth.users (F1)
-- תומך גם במטא-דאטה של Google (full_name / name / avatar_url / picture).
-- ---------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  full_name text := coalesce(meta->>'full_name', meta->>'name', '');
  v_first text := coalesce(nullif(meta->>'first_name', ''), nullif(meta->>'given_name', ''),
                           nullif(split_part(full_name, ' ', 1), ''), split_part(new.email, '@', 1));
  v_last  text := coalesce(nullif(meta->>'last_name', ''), nullif(meta->>'family_name', ''),
                           nullif(trim(substr(full_name, length(split_part(full_name, ' ', 1)) + 1)), ''), '');
begin
  insert into public.users (user_id, first_name, last_name, email, phone, avatar_url)
  values (new.id, v_first, v_last, lower(new.email),
          nullif(meta->>'phone', ''),
          coalesce(meta->>'avatar_url', meta->>'picture'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- אימייל ב-USERS נשאר מסונכרן עם auth.users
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

-- המשתמש לא משנה את האימייל ישירות בטבלת הפרופיל
create or replace function public.guard_user_update()
returns trigger language plpgsql as $$
begin
  if new.user_id <> old.user_id or (new.email <> old.email and auth.uid() is not null) then
    raise exception 'You can''t change your id or email from your profile';
  end if;
  return new;
end;
$$;

create trigger users_guard_update
  before update on public.users
  for each row execute function public.guard_user_update();

-- ---------------------------------------------------------------------
-- FRIENDSHIPS: רק הנמען מאשר/דוחה; שינוי סטטוס מעדכן responded_at.
-- בקשה שנדחתה: המבקש יכול לשלוח שוב (השורה חוזרת ל-pending).
-- ---------------------------------------------------------------------
create or replace function public.guard_friendship_update()
returns trigger language plpgsql as $$
begin
  if new.requester_id <> old.requester_id or new.addressee_id <> old.addressee_id then
    raise exception 'You can''t change who is in a friendship';
  end if;
  if new.status is distinct from old.status then
    if auth.uid() = old.addressee_id and old.status = 'pending' and new.status in ('accepted', 'rejected') then
      new.responded_at := now();
    elsif auth.uid() = old.requester_id and old.status = 'rejected' and new.status = 'pending' then
      new.created_at := now();
      new.responded_at := null;
    elsif auth.uid() is not null then
      raise exception 'That friendship change isn''t allowed';
    end if;
  end if;
  return new;
end;
$$;

create trigger friendships_guard_update
  before update on public.friendships
  for each row execute function public.guard_friendship_update();

-- ---------------------------------------------------------------------
-- FRIEND_GROUPS: היוצר הופך אוטומטית למנהל (F7)
-- ---------------------------------------------------------------------
create or replace function public.handle_new_group()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  insert into group_members (group_id, user_id, role) values (new.group_id, new.created_by, 'admin');
  return new;
end;
$$;

create trigger on_group_created
  after insert on public.friend_groups
  for each row execute function public.handle_new_group();

-- ---------------------------------------------------------------------
-- GROUP_MEMBERS: תמיד יש לפחות מנהל אחד. מנהל אחרון לא יכול לעזוב או
-- לרדת לדרגת חבר בלי למנות מחליף (אלא אם הוא החבר היחיד בקבוצה).
-- ---------------------------------------------------------------------
create or replace function public.guard_last_admin()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if old.role <> 'admin' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.role = 'admin' then
    return new;
  end if;
  -- מחיקת הקבוצה עצמה (cascade): הקבוצה כבר לא קיימת
  if not exists (select 1 from friend_groups where group_id = old.group_id) then
    return coalesce(new, old);
  end if;
  if not exists (select 1 from group_members
                 where group_id = old.group_id and role = 'admin' and user_id <> old.user_id)
     and exists (select 1 from group_members
                 where group_id = old.group_id and user_id <> old.user_id) then
    raise exception 'The last admin can''t leave without making someone else admin';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger group_members_guard_last_admin
  before update or delete on public.group_members
  for each row execute function public.guard_last_admin();

-- יציאה מקבוצה: סימוני הזמינות של החבר בתיאומים פתוחים של הקבוצה נמחקים
create or replace function public.handle_member_left()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  delete from availabilities a
  using coordinations c
  where a.coordination_id = c.coordination_id
    and c.group_id = old.group_id
    and c.status = 'open'
    and a.user_id = old.user_id;
  return old;
end;
$$;

create trigger on_group_member_left
  after delete on public.group_members
  for each row execute function public.handle_member_left();

-- ---------------------------------------------------------------------
-- COORDINATIONS: תאריך התחלה לא בעבר; תיאום סגור/מבוטל לא נפתח מחדש.
-- מפגש שנוצר מתיאום מקבל את ה-group_id של התיאום.
-- ---------------------------------------------------------------------
create or replace function public.guard_coordination()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'INSERT' then
    if new.range_start < today_il() then
      raise exception 'A plan can''t start in the past';
    end if;
    if new.respond_by is not null and new.respond_by > new.range_end then
      raise exception 'The reply-by date must be within the date range';
    end if;
  else
    if new.group_id <> old.group_id or new.created_by <> old.created_by then
      raise exception 'You can''t move a plan to another group or organizer';
    end if;
    if old.status <> 'open' and new.status = 'open' then
      raise exception 'A closed plan can''t be reopened';
    end if;
  end if;
  if new.meeting_id is not null and new.meeting_id is distinct from old.meeting_id then
    if not exists (select 1 from meetings where meeting_id = new.meeting_id and group_id = new.group_id) then
      raise exception 'A meetup from a plan must belong to the same group';
    end if;
    if exists (select 1 from slot_requests where meeting_id = new.meeting_id) then
      raise exception 'A meetup can come from one source only';
    end if;
  end if;
  return new;
end;
$$;

create trigger coordinations_guard
  before insert or update on public.coordinations
  for each row execute function public.guard_coordination();

-- AVAILABILITIES: רק חבר בקבוצה, רק בתיאום פתוח, רק בתוך הטווח
create or replace function public.guard_availability()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare c coordinations%rowtype;
begin
  select * into c from coordinations where coordination_id = coalesce(new.coordination_id, old.coordination_id);
  if tg_op = 'DELETE' then
    -- מחיקה אוטומטית ביציאה מקבוצה או במחיקת תיאום מותרת תמיד
    if c.coordination_id is null or auth.uid() is null or not is_group_member(c.group_id, old.user_id) then
      return old;
    end if;
    if c.status <> 'open' then
      raise exception 'This plan is closed, so times can''t change';
    end if;
    return old;
  end if;
  if c.status <> 'open' then
    raise exception 'This plan is closed, so times can''t change';
  end if;
  if not is_group_member(c.group_id, new.user_id) then
    raise exception 'Only group members can mark times';
  end if;
  if new.slot_date < c.range_start or new.slot_date > c.range_end then
    raise exception 'That date is outside the plan''s range';
  end if;
  return new;
end;
$$;

create trigger availabilities_guard
  before insert or update or delete on public.availabilities
  for each row execute function public.guard_availability();

-- ---------------------------------------------------------------------
-- OPEN_SLOTS: לא בעבר, ולא חופף לחלון פתוח אחר של אותו משתמש
-- ---------------------------------------------------------------------
create or replace function public.guard_open_slot()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then
    raise exception 'You can''t move a free slot to someone else';
  end if;
  if new.status = 'open' then
    if tg_op = 'INSERT' or new.slot_date <> old.slot_date or new.start_time <> old.start_time then
      if (new.slot_date + new.start_time) < (now() at time zone 'Asia/Jerusalem') then
        raise exception 'A free slot can''t be in the past';
      end if;
    end if;
    if exists (select 1 from open_slots o
               where o.owner_id = new.owner_id
                 and o.status = 'open'
                 and o.slot_id is distinct from new.slot_id
                 and o.slot_date = new.slot_date
                 and o.start_time < new.end_time
                 and new.start_time < o.end_time) then
      raise exception 'This overlaps another free slot of yours';
    end if;
  end if;
  return new;
end;
$$;

create trigger open_slots_guard
  before insert or update on public.open_slots
  for each row execute function public.guard_open_slot();

-- ביטול חלון: בקשות ממתינות עליו מבוטלות (F21)
create or replace function public.handle_slot_closed()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status in ('cancelled', 'expired') and old.status = 'open' then
    perform set_config('squadle.internal', 'on', true);
    update slot_requests set status = 'cancelled' where slot_id = new.slot_id and status = 'pending';
    perform set_config('squadle.internal', '', true);
  end if;
  return new;
end;
$$;

create trigger on_slot_closed
  after update of status on public.open_slots
  for each row execute function public.handle_slot_closed();

-- ---------------------------------------------------------------------
-- SLOT_REQUESTS: אי אפשר לבקש חלון של עצמך; רק על חלון שרואים ושפתוח.
-- אישור (approved) רק דרך פונקציית האישור האטומית (שלב 6), שמדליקה דגל.
-- ---------------------------------------------------------------------
create or replace function public.guard_slot_request()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare
  v_owner uuid;
  v_internal boolean := coalesce(current_setting('squadle.internal', true), '') = 'on';
begin
  select owner_id into v_owner from open_slots where slot_id = new.slot_id;
  if tg_op = 'INSERT' then
    if new.requester_id = v_owner then
      raise exception 'You can''t request your own free slot';
    end if;
    if not v_internal and not can_see_slot(new.slot_id, new.requester_id) then
      raise exception 'This free slot isn''t open or isn''t shared with you';
    end if;
    if new.status <> 'pending' and not v_internal then
      raise exception 'A new request starts as pending';
    end if;
    return new;
  end if;

  if new.slot_id <> old.slot_id or new.requester_id <> old.requester_id then
    raise exception 'You can''t move a request';
  end if;
  if v_internal or auth.uid() is null or new.status = old.status then
    return new;
  end if;
  if auth.uid() = old.requester_id and old.status = 'pending' and new.status = 'cancelled' then
    return new;
  end if;
  -- חידוש בקשה שבוטלה
  if auth.uid() = old.requester_id and old.status = 'cancelled' and new.status = 'pending'
     and can_see_slot(old.slot_id, old.requester_id) then
    new.created_at := now();
    return new;
  end if;
  if auth.uid() = v_owner and old.status = 'pending' and new.status = 'rejected' then
    return new;
  end if;
  raise exception 'That request change isn''t allowed';
end;
$$;

create trigger slot_requests_guard
  before insert or update on public.slot_requests
  for each row execute function public.guard_slot_request();

-- מפגש שנוצר מבקשה הוא מפגש אישי (group_id ריק), ולא מקושר גם לתיאום
create or replace function public.guard_request_meeting()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.meeting_id is not null and new.meeting_id is distinct from old.meeting_id then
    if not exists (select 1 from meetings where meeting_id = new.meeting_id and group_id is null) then
      raise exception 'A meetup from a free slot is a personal meetup';
    end if;
    if exists (select 1 from coordinations where meeting_id = new.meeting_id) then
      raise exception 'A meetup can come from one source only';
    end if;
  end if;
  return new;
end;
$$;

create trigger slot_requests_guard_meeting
  before update of meeting_id on public.slot_requests
  for each row execute function public.guard_request_meeting();

-- ---------------------------------------------------------------------
-- MEETINGS: לפחות 2 משתתפים — נבדק בסוף הטרנזקציה (constraint trigger
-- נדחה), כי המפגש והמשתתפים נוצרים יחד בפונקציה אחת.
-- ---------------------------------------------------------------------
create or replace function public.check_meeting_min_participants()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare v_id bigint := coalesce(new.meeting_id, old.meeting_id);
begin
  if not exists (select 1 from meetings where meeting_id = v_id) then
    return null;   -- המפגש נמחק
  end if;
  if (select count(*) from meeting_participants where meeting_id = v_id) < 2 then
    raise exception 'A meetup needs at least 2 people';
  end if;
  return null;
end;
$$;

create constraint trigger meetings_min_participants
  after insert on public.meetings
  deferrable initially deferred
  for each row execute function public.check_meeting_min_participants();

create constraint trigger meeting_participants_min
  after delete on public.meeting_participants
  deferrable initially deferred
  for each row execute function public.check_meeting_min_participants();

-- יוצר המפגש "מגיע" כברירת מחדל; שאר המשתתפים "טרם השיב"
create or replace function public.default_creator_rsvp()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if exists (select 1 from meetings where meeting_id = new.meeting_id and created_by = new.user_id) then
    new.rsvp := 'going';
  end if;
  return new;
end;
$$;

create trigger meeting_participants_creator_rsvp
  before insert on public.meeting_participants
  for each row execute function public.default_creator_rsvp();

-- משתתף משנה רק את אישור ההגעה של עצמו
create or replace function public.guard_participant_update()
returns trigger language plpgsql as $$
begin
  if new.meeting_id <> old.meeting_id or new.user_id <> old.user_id then
    raise exception 'You can''t move a participant';
  end if;
  return new;
end;
$$;

create trigger meeting_participants_guard
  before update on public.meeting_participants
  for each row execute function public.guard_participant_update();

-- ---------------------------------------------------------------------
-- PHOTOS: רק משתתף מעלה, ורק למפגש שהתקיים (F26)
-- ---------------------------------------------------------------------
create or replace function public.guard_photo()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if not exists (select 1 from meeting_participants
                 where meeting_id = new.meeting_id and user_id = new.uploaded_by) then
    raise exception 'Only people at the meetup can add photos';
  end if;
  if not meeting_has_happened(new.meeting_id) then
    raise exception 'Photos can be added only after the meetup happened';
  end if;
  return new;
end;
$$;

create trigger photos_guard
  before insert on public.photos
  for each row execute function public.guard_photo();
