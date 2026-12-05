# Squadle – Data Structure Diagram (DSD) — proposal for approval

Based on SPEC.md and DECISIONS.md. Relational model, normalized to 3NF, PostgreSQL (Supabase).
Nothing here is built yet.

## Conventions
- `PK` primary key, `FK` foreign key, `UQ` unique, `NN` not null.
- Surrogate keys are `bigint` identity, except `USERS.user_id`, which is a `uuid` because it must equal the Supabase Auth user id.
- Times are Israel time. A date is one `date` column; a time of day is one `time` column.
- Statuses are closed lists enforced with `CHECK`.
- Derived values are never stored: "is past", counts, overlaps and "who is free together" are computed in queries.

## Diagram

```mermaid
erDiagram
    USERS ||--o{ FRIENDSHIPS : "sends (requester)"
    USERS ||--o{ FRIENDSHIPS : "receives (addressee)"
    USERS ||--o{ FRIEND_GROUPS : owns
    FRIEND_GROUPS ||--o{ FRIEND_GROUP_MEMBERS : contains
    USERS ||--o{ FRIEND_GROUP_MEMBERS : "is listed in"
    USERS ||--o{ FREE_SLOTS : marks
    FREE_SLOTS ||--o{ FREE_SLOT_VISIBLE_GROUPS : "shown to"
    FRIEND_GROUPS ||--o{ FREE_SLOT_VISIBLE_GROUPS : "sees"
    FREE_SLOTS ||--o{ FREE_SLOT_VISIBLE_FRIENDS : "shown to"
    USERS ||--o{ FREE_SLOT_VISIBLE_FRIENDS : "sees"
    USERS ||--o{ PLANS : hosts
    PLANS ||--o{ PLAN_VISIBLE_GROUPS : "shown to"
    FRIEND_GROUPS ||--o{ PLAN_VISIBLE_GROUPS : "sees"
    PLANS ||--o{ PLAN_VISIBLE_FRIENDS : "shown to"
    USERS ||--o{ PLAN_VISIBLE_FRIENDS : "sees"
    PLANS ||--o{ PLAN_PARTICIPANTS : has
    USERS ||--o{ PLAN_PARTICIPANTS : "takes part in"
    PLAN_PARTICIPANTS ||--o| JOIN_SUGGESTIONS : "comes with"
    PLANS ||--o{ PLAN_PHOTOS : "album has"
    USERS ||--o{ PLAN_PHOTOS : uploads
    PLANS ||--o{ PLAN_NOTES : "album has"
    USERS ||--o{ PLAN_NOTES : writes
    USERS ||--o{ NOTIFICATIONS : receives
    USERS |o--o{ NOTIFICATIONS : "caused by (actor)"
    FRIENDSHIPS |o--o{ NOTIFICATIONS : "about"
    PLANS |o--o{ NOTIFICATIONS : "about"
```

## Tables

### 1. USERS — a person's profile (one row per Supabase Auth account)
| Column | Type | Keys / rules |
|---|---|---|
| user_id | uuid | PK, FK → auth.users |
| first_name | text | NN |
| last_name | text | NN |
| email | text | NN, UQ (lowercase) |
| phone | text | NN, UQ (stored normalized, e.g. `0501234567`) |
| avatar_url | text | |
| created_at | timestamptz | NN |

### 2. FRIENDSHIPS — a friend request and, once accepted, the friendship
| Column | Type | Keys / rules |
|---|---|---|
| friendship_id | bigint | PK (surrogate: the row has a status lifecycle) |
| requester_id | uuid | NN, FK → USERS |
| addressee_id | uuid | NN, FK → USERS |
| status | text | NN, CHECK in (`pending`, `accepted`, `declined`) |
| created_at | timestamptz | NN |
| responded_at | timestamptz | |

Rules: requester ≠ addressee. One row per pair in either direction: `UQ (least(requester_id, addressee_id), greatest(…))`.

### 3. FRIEND_GROUPS — a private list owned by one user ("Close Friends")
| Column | Type | Keys / rules |
|---|---|---|
| group_id | bigint | PK |
| owner_id | uuid | NN, FK → USERS |
| name | text | NN, `UQ (owner_id, name)` |
| created_at | timestamptz | NN |

### 4. FRIEND_GROUP_MEMBERS — who is on the list (junction)
| Column | Type | Keys / rules |
|---|---|---|
| group_id | bigint | PK, FK → FRIEND_GROUPS |
| member_id | uuid | PK, FK → USERS |
| added_at | timestamptz | NN |

Rules: the member must be an accepted friend of the group's owner. When a friendship ends, the person is removed from the other person's groups.

### 5. FREE_SLOTS — "I'm free" time windows
| Column | Type | Keys / rules |
|---|---|---|
| slot_id | bigint | PK |
| owner_id | uuid | NN, FK → USERS |
| slot_date | date | NN |
| start_time | time | NN |
| end_time | time | NN, end_time > start_time |
| note | text | |
| visibility | text | NN, CHECK in (`all_friends`, `custom`) |
| created_at | timestamptz | NN |

Rules: a user's slots can't overlap (exclusion constraint on owner + time range). No status column: removing a slot deletes the row, and "past" is computed from the date. A `custom` slot must have at least one visible group or friend.

### 6. FREE_SLOT_VISIBLE_GROUPS — custom audience: whole Friend Groups (junction)
| Column | Type | Keys / rules |
|---|---|---|
| slot_id | bigint | PK, FK → FREE_SLOTS |
| group_id | bigint | PK, FK → FRIEND_GROUPS |

Rule: the group must belong to the slot's owner. Visibility is live: it follows the group's members at the moment of viewing.

### 7. FREE_SLOT_VISIBLE_FRIENDS — custom audience: individual friends (junction)
| Column | Type | Keys / rules |
|---|---|---|
| slot_id | bigint | PK, FK → FREE_SLOTS |
| user_id | uuid | PK, FK → USERS |

Rule: the user must be an accepted friend of the slot's owner.

### 8. PLANS — an activity ("Make a plan")
| Column | Type | Keys / rules |
|---|---|---|
| plan_id | bigint | PK |
| host_id | uuid | NN, FK → USERS |
| title | text | NN |
| plan_date | date | optional |
| start_time | time | optional; only when plan_date is set |
| location | text | optional |
| visibility | text | NN, CHECK in (`all_friends`, `custom`) |
| status | text | NN, CHECK in (`active`, `cancelled`) |
| created_at | timestamptz | NN |

Rules: a plan can start with only a title. "Happened / past" is computed from plan_date. A `custom` plan with no visible groups or friends is seen only by its participants. A plan created from overlapping free time is a normal plan (the overlap only pre-fills the form), so no link to FREE_SLOTS is stored.

### 9. PLAN_VISIBLE_GROUPS — who can see the plan and ask to join: whole Friend Groups (junction)
| Column | Type | Keys / rules |
|---|---|---|
| plan_id | bigint | PK, FK → PLANS |
| group_id | bigint | PK, FK → FRIEND_GROUPS |

Rule: the group must belong to the host. Live, like slot visibility.

### 10. PLAN_VISIBLE_FRIENDS — who can see the plan and ask to join: individual friends (junction)
| Column | Type | Keys / rules |
|---|---|---|
| plan_id | bigint | PK, FK → PLANS |
| user_id | uuid | PK, FK → USERS |

Rule: the user must be an accepted friend of the host.

### 11. PLAN_PARTICIPANTS — invitations, join requests and confirmed participants
| Column | Type | Keys / rules |
|---|---|---|
| participation_id | bigint | PK (surrogate: the row has a status lifecycle) |
| plan_id | bigint | NN, FK → PLANS |
| user_id | uuid | NN, FK → USERS; `UQ (plan_id, user_id)` |
| status | text | NN, CHECK in (`invited`, `requested`, `confirmed`, `declined`, `rejected`, `left`) |
| created_at | timestamptz | NN |
| responded_at | timestamptz | |

Status meanings and allowed moves:
- `invited` (the host invited them) → `confirmed` (accepted) or `declined` (said no).
- `requested` (they asked to join) → `confirmed` (host approved) or `rejected` (host declined).
- `confirmed` → `left` (left the plan).
- The host is a `confirmed` row of their own plan, added automatically. The host can't leave; they cancel instead.
- Only the host invites, and only their friends. Inviting a Friend Group adds one `invited` row per current member (a one-time copy).
- Only someone who can see the plan can request to join.

### 12. JOIN_SUGGESTIONS — details suggested with a join request (1:1 with a request)
| Column | Type | Keys / rules |
|---|---|---|
| suggestion_id | bigint | PK |
| participation_id | bigint | NN, FK → PLAN_PARTICIPANTS, UQ (1:1) |
| suggested_date | date | |
| suggested_time | time | |
| suggested_location | text | |
| created_at | timestamptz | NN |

Rules: at least one of the three is set, and only for a request (status was `requested`). The host decides whether to copy any of them into the plan. No voting.

### 13. PLAN_PHOTOS — photos in a plan's album
| Column | Type | Keys / rules |
|---|---|---|
| photo_id | bigint | PK |
| plan_id | bigint | NN, FK → PLANS |
| uploaded_by | uuid | NN, FK → USERS |
| file_url | text | NN |
| caption | text | |
| uploaded_at | timestamptz | NN |

### 14. PLAN_NOTES — shared notes in a plan's album
| Column | Type | Keys / rules |
|---|---|---|
| note_id | bigint | PK |
| plan_id | bigint | NN, FK → PLANS |
| author_id | uuid | NN, FK → USERS |
| body | text | NN |
| created_at | timestamptz | NN |

Rules for 13–14: only `confirmed` participants view and add; not on a cancelled plan; only from the plan's date onward ("during and after the event"). The author or the host can delete.

### 15. NOTIFICATIONS — the in-app notifications panel
| Column | Type | Keys / rules |
|---|---|---|
| notification_id | bigint | PK |
| recipient_id | uuid | NN, FK → USERS |
| actor_id | uuid | FK → USERS (who caused it) |
| type | text | NN, CHECK in (`friend_request`, `friend_accepted`, `plan_invite`, `join_request`, `join_approved`, `join_rejected`, `plan_cancelled`, `plan_updated`, `participant_left`) |
| friendship_id | bigint | FK → FRIENDSHIPS (for friend types) |
| plan_id | bigint | FK → PLANS (for plan types) |
| created_at | timestamptz | NN |
| read_at | timestamptz | null = unread |

Rules: a CHECK ties each type to the right reference (friend types → friendship_id; plan types → plan_id). The text shown is built from the type and the referenced rows, so names and titles aren't copied in. Rows are created by database triggers, not by the app.

### 16. PENDING_PLAN_INVITES — plan invites waiting for a friend request to be accepted
| Column | Type | Keys / rules |
|---|---|---|
| friendship_id | bigint | PK, FK → FRIENDSHIPS |
| plan_id | bigint | PK, FK → PLANS |

Rules: added only by the plan's host, who sent the friend request, while it's pending. When the request is accepted, each row becomes a PLAN_PARTICIPANTS row with status `invited` (if the plan is still active) and is removed; when it's declined or withdrawn, the rows are removed. Only the host can see them.

## Relationships and cardinality (min, max)

| # | Relationship | Side A (min,max) | Side B (min,max) | Meaning |
|---|---|---|---|---|
| 1 | USERS sends FRIENDSHIPS | USERS (0,N) | FRIENDSHIPS (1,1) | each request has one requester |
| 2 | USERS receives FRIENDSHIPS | USERS (0,N) | FRIENDSHIPS (1,1) | each request has one addressee |
| 3 | USERS owns FRIEND_GROUPS | USERS (0,N) | FRIEND_GROUPS (1,1) | a group has exactly one owner |
| 4 | FRIEND_GROUPS contains USERS (via FRIEND_GROUP_MEMBERS) | FRIEND_GROUPS (0,N) | USERS (0,N) | a group may be empty; a user may be in many lists |
| 5 | USERS marks FREE_SLOTS | USERS (0,N) | FREE_SLOTS (1,1) | |
| 6 | FREE_SLOTS shown to FRIEND_GROUPS (via FREE_SLOT_VISIBLE_GROUPS) | FREE_SLOTS (0,N) | FRIEND_GROUPS (0,N) | only for `custom` slots |
| 7 | FREE_SLOTS shown to USERS (via FREE_SLOT_VISIBLE_FRIENDS) | FREE_SLOTS (0,N) | USERS (0,N) | only for `custom` slots |
| 8 | USERS hosts PLANS | USERS (0,N) | PLANS (1,1) | one host per plan |
| 9 | PLANS shown to FRIEND_GROUPS (via PLAN_VISIBLE_GROUPS) | PLANS (0,N) | FRIEND_GROUPS (0,N) | only for `custom` plans |
| 10 | PLANS shown to USERS (via PLAN_VISIBLE_FRIENDS) | PLANS (0,N) | USERS (0,N) | only for `custom` plans |
| 11 | PLANS has USERS (via PLAN_PARTICIPANTS) | PLANS (1,N) | USERS (0,N) | at least the host |
| 12 | PLAN_PARTICIPANTS comes with JOIN_SUGGESTIONS | PLAN_PARTICIPANTS (0,1) | JOIN_SUGGESTIONS (1,1) | 1:1, FK + UNIQUE |
| 13 | PLANS album has PLAN_PHOTOS | PLANS (0,N) | PLAN_PHOTOS (1,1) | album starts empty |
| 14 | USERS uploads PLAN_PHOTOS | USERS (0,N) | PLAN_PHOTOS (1,1) | |
| 15 | PLANS album has PLAN_NOTES | PLANS (0,N) | PLAN_NOTES (1,1) | |
| 16 | USERS writes PLAN_NOTES | USERS (0,N) | PLAN_NOTES (1,1) | |
| 17 | USERS receives NOTIFICATIONS | USERS (0,N) | NOTIFICATIONS (1,1) | |
| 18 | USERS causes NOTIFICATIONS | USERS (0,N) | NOTIFICATIONS (0,1) | actor is optional |
| 19 | FRIENDSHIPS referenced by NOTIFICATIONS | FRIENDSHIPS (0,N) | NOTIFICATIONS (0,1) | |
| 20 | PLANS referenced by NOTIFICATIONS | PLANS (0,N) | NOTIFICATIONS (0,1) | |
| 21 | FRIENDSHIPS hold PENDING_PLAN_INVITES | FRIENDSHIPS (0,N) | PENDING_PLAN_INVITES (1,1) | only while the request is pending |
| 22 | PLANS hold PENDING_PLAN_INVITES | PLANS (0,N) | PENDING_PLAN_INVITES (1,1) | |

## Computed in queries, not stored
- **Friends list:** FRIENDSHIPS with status `accepted`, in either direction.
- **Who can see a free slot / plan:** `all_friends` → every accepted friend of the owner; `custom` → members of the selected groups *right now* plus the selected friends. Participants always see their plan.
- **Calendar day cells:** my plans (participations that are `confirmed`, `invited` or `requested`), my free slots, and friends' free slots I can see, for the month shown.
- **Heatmap:** for each date and time window, how many of the friends in the current filter (all visible friends, a Friend Group, or chosen friends) have overlapping visible free slots. Highlighted where 2 or more are free.
- **"When are all invitees free" (plan creation):** the intersection of the invitees' free slots that the host is allowed to see.
- **History / archive:** plans whose date has passed, not cancelled, where I was `confirmed`.
- **Unread count on the bell:** NOTIFICATIONS where read_at is null.

## Permissions (Row Level Security), in short
- USERS: any signed-in user can find others by exact phone number only. The email and phone of others are not readable otherwise. Each user edits only their own row.
- FRIENDSHIPS: only the two people involved.
- FRIEND_GROUPS, FRIEND_GROUP_MEMBERS: only the owner. Members can't see that they're on a list.
- FREE_SLOTS and their visibility tables: the owner, plus viewers allowed by the visibility rule (viewers see the slot, not the audience list).
- PLANS: the host and confirmed participants always; while active, also anyone with a participation row (invited, requested, or who declined, was declined or left, so they can ask again) and anyone allowed by the visibility rule. A cancelled plan is seen only by the host and confirmed participants. Visibility tables: host only.
- PLAN_PARTICIPANTS: the host sees all rows; others who can see the plan see confirmed participants; each person sees their own row.
- JOIN_SUGGESTIONS: the host and the person who suggested.
- PLAN_PHOTOS, PLAN_NOTES: confirmed participants only.
- NOTIFICATIONS: only the recipient (who can mark them read).

## 3NF check
- **1NF:** every column holds one value. No lists in columns: every many-to-many (group members, slot and plan audiences, plan participants) has its own junction table. Dates are single `date` columns.
- **2NF:** junction tables with composite keys (FRIEND_GROUP_MEMBERS, FREE_SLOT_VISIBLE_*, PLAN_VISIBLE_*) have no non-key columns that depend on only part of the key (`added_at` depends on the whole pair). Tables with a status lifecycle use a surrogate key and a UNIQUE on the natural pair.
- **3NF:** no non-key column depends on another non-key column. Names, titles and counts are not copied into other tables (e.g. NOTIFICATIONS stores references, not text). Derived values (past, overlap, counts, unread) are computed.

## Compared with the database built from the old spec
- Kept, with changes: USERS (phone required and unique, login by email or phone), FRIENDSHIPS (`rejected` → `declined`), FRIEND_GROUPS + members (now private lists; no admin role, description, photo or join link), FREE_SLOTS + visibility tables (no `taken`/`expired` status), PHOTOS → PLAN_PHOTOS.
- Replaced: MEETINGS → PLANS (everything optional except the title; visibility added), MEETING_PARTICIPANTS → PLAN_PARTICIPANTS (status lifecycle instead of RSVP).
- New: PLAN_VISIBLE_GROUPS, PLAN_VISIBLE_FRIENDS, JOIN_SUGGESTIONS, PLAN_NOTES, NOTIFICATIONS.
- Removed: COORDINATIONS, AVAILABILITIES, SLOT_REQUESTS.

## Questions
All answered; the answers are in DECISIONS.md (Activities, Friends & Groups).
