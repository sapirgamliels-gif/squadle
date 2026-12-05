-- =====================================================================
-- Squadle — סכמת בסיס הנתונים (שלב 1: תשתית)
-- מימוש ה-DSD ממסמך האפיון: 13 טבלאות, מנורמל עד 3NF.
--
-- סטייה מכוונת אחת מה-DSD: user_id הוא uuid ולא int, כי הוא חייב להיות
-- זהה למזהה של auth.users ב-Supabase. שאר המפתחות הם bigint identity.
-- ערכי הסטטוסים נשמרים באנגלית (CHECK עם רשימה סגורה) ומתורגמים בממשק.
-- =====================================================================

-- ---------------------------------------------------------------------
-- USERS — פרופיל ציבורי, שורה אחת לכל משתמש ב-auth.users
-- ---------------------------------------------------------------------
create table public.users (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  first_name  text not null default '',
  last_name   text not null default '',
  email       text not null unique,
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- FRIENDSHIPS — קשר רקורסיבי משתמש↔משתמש (מבקש / נמען)
-- ---------------------------------------------------------------------
create table public.friendships (
  friendship_id bigint generated always as identity primary key,
  requester_id  uuid not null references public.users (user_id) on delete cascade,
  addressee_id  uuid not null references public.users (user_id) on delete cascade,
  status        text not null default 'pending'
                check (status in ('pending', 'accepted', 'rejected')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  check (requester_id <> addressee_id)
);
-- חברות אחת לכל זוג, בלי תלות בכיוון: (א,ב) ו-(ב,א) הם אותו זוג
create unique index friendships_pair_uq
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

-- ---------------------------------------------------------------------
-- FRIEND_GROUPS + GROUP_MEMBERS
-- (FRIEND_GROUPS ולא GROUPS, כי GROUPS מילה שמורה בחלק ממערכות ה-SQL)
-- ---------------------------------------------------------------------
create table public.friend_groups (
  group_id    bigint generated always as identity primary key,
  name        text not null check (length(trim(name)) > 0),
  description text,
  image_url   text,
  created_by  uuid not null references public.users (user_id) on delete restrict,
  created_at  timestamptz not null default now()
);

create table public.group_members (
  group_id  bigint not null references public.friend_groups (group_id) on delete cascade,
  user_id   uuid   not null references public.users (user_id) on delete cascade,
  role      text   not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

-- ---------------------------------------------------------------------
-- MEETINGS (לפני COORDINATIONS ו-SLOT_REQUESTS, שמצביעים אליה)
-- group_id ריק = מפגש אישי (נוצר מבקשה לחלון פנוי)
-- ---------------------------------------------------------------------
create table public.meetings (
  meeting_id   bigint generated always as identity primary key,
  group_id     bigint references public.friend_groups (group_id) on delete cascade,
  created_by   uuid   not null references public.users (user_id) on delete cascade,
  title        text   not null check (length(trim(title)) > 0),
  meeting_date date   not null,
  start_time   time,
  location     text,
  status       text   not null default 'scheduled'
               check (status in ('scheduled', 'happened', 'cancelled')),
  created_at   timestamptz not null default now()
);
create index meetings_group_idx on public.meetings (group_id);
create index meetings_date_idx  on public.meetings (meeting_date);

create table public.meeting_participants (
  meeting_id bigint not null references public.meetings (meeting_id) on delete cascade,
  user_id    uuid   not null references public.users (user_id) on delete cascade,
  rsvp       text   not null default 'pending'
             check (rsvp in ('pending', 'going', 'maybe', 'not_going')),
  primary key (meeting_id, user_id)
);
create index meeting_participants_user_idx on public.meeting_participants (user_id);

create table public.photos (
  photo_id    bigint generated always as identity primary key,
  meeting_id  bigint not null references public.meetings (meeting_id) on delete cascade,
  uploaded_by uuid   not null references public.users (user_id) on delete cascade,
  file_url    text   not null,
  caption     text,
  uploaded_at timestamptz not null default now()
);
create index photos_meeting_idx on public.photos (meeting_id);

-- ---------------------------------------------------------------------
-- COORDINATIONS + AVAILABILITIES (תיאום מפגש קבוצתי)
-- ---------------------------------------------------------------------
create table public.coordinations (
  coordination_id bigint generated always as identity primary key,
  group_id        bigint not null references public.friend_groups (group_id) on delete cascade,
  created_by      uuid   not null references public.users (user_id) on delete cascade,
  meeting_id      bigint unique references public.meetings (meeting_id) on delete set null,
  title           text   not null check (length(trim(title)) > 0),
  range_start     date   not null,
  range_end       date   not null,
  respond_by      date,
  status          text   not null default 'open'
                  check (status in ('open', 'closed', 'cancelled')),
  created_at      timestamptz not null default now(),
  check (range_end >= range_start),
  check (range_end - range_start <= 30)           -- עד 31 ימים
);
create index coordinations_group_idx on public.coordinations (group_id);

create table public.availabilities (
  coordination_id bigint not null references public.coordinations (coordination_id) on delete cascade,
  user_id         uuid   not null references public.users (user_id) on delete cascade,
  slot_date       date   not null,
  day_part        text   not null check (day_part in ('morning', 'noon', 'evening')),
  primary key (coordination_id, user_id, slot_date, day_part)
);
-- מפת החפיפות היא ספירה מקובצת לפי (slot_date, day_part) בתוך תיאום
create index availabilities_heatmap_idx
  on public.availabilities (coordination_id, slot_date, day_part);

-- ---------------------------------------------------------------------
-- OPEN_SLOTS + נראות + SLOT_REQUESTS (חלונות פנויים לקפה)
-- ---------------------------------------------------------------------
create table public.open_slots (
  slot_id    bigint generated always as identity primary key,
  owner_id   uuid   not null references public.users (user_id) on delete cascade,
  slot_date  date   not null,
  start_time time   not null,
  end_time   time   not null,
  note       text,
  visibility text   not null default 'all_friends'
             check (visibility in ('all_friends', 'custom')),
  status     text   not null default 'open'
             check (status in ('open', 'taken', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index open_slots_owner_idx on public.open_slots (owner_id);
create index open_slots_date_idx  on public.open_slots (slot_date) where status = 'open';

create table public.slot_visible_groups (
  slot_id  bigint not null references public.open_slots (slot_id) on delete cascade,
  group_id bigint not null references public.friend_groups (group_id) on delete cascade,
  primary key (slot_id, group_id)
);
create index slot_visible_groups_group_idx on public.slot_visible_groups (group_id);

create table public.slot_visible_users (
  slot_id bigint not null references public.open_slots (slot_id) on delete cascade,
  user_id uuid   not null references public.users (user_id) on delete cascade,
  primary key (slot_id, user_id)
);
create index slot_visible_users_user_idx on public.slot_visible_users (user_id);

create table public.slot_requests (
  request_id   bigint generated always as identity primary key,
  slot_id      bigint not null references public.open_slots (slot_id) on delete cascade,
  requester_id uuid   not null references public.users (user_id) on delete cascade,
  meeting_id   bigint unique references public.meetings (meeting_id) on delete set null,
  message      text,
  status       text   not null default 'pending'
               check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at   timestamptz not null default now(),
  unique (slot_id, requester_id)                  -- בקשה אחת לכל משתמש לכל חלון
);
create index slot_requests_requester_idx on public.slot_requests (requester_id);
