-- =====================================================================
-- Squadle — database schema (docs/DSD.md, approved)
-- 15 tables, normalized to 3NF. Derived values (past, counts, overlaps,
-- unread) are computed in queries, never stored.
-- =====================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------- 1 USERS
create table public.users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  first_name text not null check (length(trim(first_name)) > 0),
  last_name  text not null check (length(trim(last_name)) > 0),
  email      text not null unique check (email = lower(email)),
  phone      text not null unique check (phone ~ '^0\d{8,9}$'),   -- stored normalized: 0501234567
  avatar_url text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------- 2 FRIENDSHIPS
create table public.friendships (
  friendship_id bigint generated always as identity primary key,
  requester_id  uuid not null references public.users (user_id) on delete cascade,
  addressee_id  uuid not null references public.users (user_id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  check (requester_id <> addressee_id)
);
-- One row per pair, whichever direction
create unique index friendships_pair_uq
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

-- -------------------------------------------- 3 FRIEND_GROUPS (private lists)
create table public.friend_groups (
  group_id   bigint generated always as identity primary key,
  owner_id   uuid not null references public.users (user_id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

-- ------------------------------------------------- 4 FRIEND_GROUP_MEMBERS
create table public.friend_group_members (
  group_id  bigint not null references public.friend_groups (group_id) on delete cascade,
  member_id uuid   not null references public.users (user_id) on delete cascade,
  added_at  timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index friend_group_members_member_idx on public.friend_group_members (member_id);

-- ----------------------------------------------------------- 5 FREE_SLOTS
create table public.free_slots (
  slot_id    bigint generated always as identity primary key,
  owner_id   uuid not null references public.users (user_id) on delete cascade,
  slot_date  date not null,
  start_time time not null,
  end_time   time not null,
  note       text check (length(note) <= 200),
  visibility text not null default 'all_friends' check (visibility in ('all_friends', 'custom')),
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  -- A user's free time slots can't overlap each other
  constraint free_slots_no_overlap exclude using gist (
    owner_id with =,
    tsrange(slot_date + start_time, slot_date + end_time) with &&
  )
);
create index free_slots_date_idx on public.free_slots (slot_date);

-- --------------------------------------------- 6 FREE_SLOT_VISIBLE_GROUPS
create table public.free_slot_visible_groups (
  slot_id  bigint not null references public.free_slots (slot_id) on delete cascade,
  group_id bigint not null references public.friend_groups (group_id) on delete cascade,
  primary key (slot_id, group_id)
);
create index free_slot_visible_groups_group_idx on public.free_slot_visible_groups (group_id);

-- -------------------------------------------- 7 FREE_SLOT_VISIBLE_FRIENDS
create table public.free_slot_visible_friends (
  slot_id bigint not null references public.free_slots (slot_id) on delete cascade,
  user_id uuid   not null references public.users (user_id) on delete cascade,
  primary key (slot_id, user_id)
);
create index free_slot_visible_friends_user_idx on public.free_slot_visible_friends (user_id);

-- ---------------------------------------------------------------- 8 PLANS
create table public.plans (
  plan_id    bigint generated always as identity primary key,
  host_id    uuid not null references public.users (user_id) on delete cascade,
  title      text not null check (length(trim(title)) between 1 and 80),
  plan_date  date,
  start_time time,
  location   text check (length(location) <= 120),
  visibility text not null default 'all_friends' check (visibility in ('all_friends', 'custom')),
  status     text not null default 'active' check (status in ('active', 'cancelled')),
  created_at timestamptz not null default now(),
  check (start_time is null or plan_date is not null)
);
create index plans_host_idx on public.plans (host_id);
create index plans_date_idx on public.plans (plan_date);

-- ---------------------------------------------------- 9 PLAN_VISIBLE_GROUPS
create table public.plan_visible_groups (
  plan_id  bigint not null references public.plans (plan_id) on delete cascade,
  group_id bigint not null references public.friend_groups (group_id) on delete cascade,
  primary key (plan_id, group_id)
);
create index plan_visible_groups_group_idx on public.plan_visible_groups (group_id);

-- --------------------------------------------------- 10 PLAN_VISIBLE_FRIENDS
create table public.plan_visible_friends (
  plan_id bigint not null references public.plans (plan_id) on delete cascade,
  user_id uuid   not null references public.users (user_id) on delete cascade,
  primary key (plan_id, user_id)
);
create index plan_visible_friends_user_idx on public.plan_visible_friends (user_id);

-- ------------------------------------------------------ 11 PLAN_PARTICIPANTS
create table public.plan_participants (
  participation_id bigint generated always as identity primary key,
  plan_id          bigint not null references public.plans (plan_id) on delete cascade,
  user_id          uuid   not null references public.users (user_id) on delete cascade,
  status           text   not null check (status in ('invited', 'requested', 'confirmed', 'declined', 'rejected', 'left')),
  created_at       timestamptz not null default now(),
  responded_at     timestamptz,
  unique (plan_id, user_id)
);
create index plan_participants_user_idx on public.plan_participants (user_id);

-- ------------------------------------------------------- 12 JOIN_SUGGESTIONS
create table public.join_suggestions (
  suggestion_id      bigint generated always as identity primary key,
  participation_id   bigint not null unique references public.plan_participants (participation_id) on delete cascade,
  suggested_date     date,
  suggested_time     time,
  suggested_location text check (length(suggested_location) <= 120),
  created_at         timestamptz not null default now(),
  check (suggested_date is not null or suggested_time is not null or suggested_location is not null)
);

-- ------------------------------------------------------------ 13 PLAN_PHOTOS
create table public.plan_photos (
  photo_id    bigint generated always as identity primary key,
  plan_id     bigint not null references public.plans (plan_id) on delete cascade,
  uploaded_by uuid   not null references public.users (user_id) on delete cascade,
  file_url    text   not null,   -- the file's path in the private plan-photos bucket
  caption     text check (length(caption) <= 300),
  uploaded_at timestamptz not null default now()
);
create index plan_photos_plan_idx on public.plan_photos (plan_id);

-- ------------------------------------------------------------- 14 PLAN_NOTES
create table public.plan_notes (
  note_id    bigint generated always as identity primary key,
  plan_id    bigint not null references public.plans (plan_id) on delete cascade,
  author_id  uuid   not null references public.users (user_id) on delete cascade,
  body       text   not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index plan_notes_plan_idx on public.plan_notes (plan_id);

-- ---------------------------------------------------------- 15 NOTIFICATIONS
create table public.notifications (
  notification_id bigint generated always as identity primary key,
  recipient_id    uuid not null references public.users (user_id) on delete cascade,
  actor_id        uuid references public.users (user_id) on delete cascade,
  type            text not null check (type in (
                    'friend_request', 'friend_accepted',
                    'plan_invite', 'join_request', 'join_approved', 'join_rejected',
                    'plan_cancelled', 'plan_updated', 'participant_left')),
  friendship_id   bigint references public.friendships (friendship_id) on delete cascade,
  plan_id         bigint references public.plans (plan_id) on delete cascade,
  created_at      timestamptz not null default now(),
  read_at         timestamptz,
  -- Each type points at the right row
  check (
    (type in ('friend_request', 'friend_accepted') and friendship_id is not null and plan_id is null)
    or (type not in ('friend_request', 'friend_accepted') and plan_id is not null and friendship_id is null)
  )
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
