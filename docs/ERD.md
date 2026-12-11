# Squadle – Entity Relationship Diagram (ERD), conceptual model

Chen notation, following the course rules (checklist at the end). This is the **conceptual** model: no foreign keys and no
implementation columns. The relational model that implements it is `docs/DSD.md`. Both are built from the real database:
the migrations in `supabase/migrations/` and `docs/schema.json`, which is generated from them. In the "Source" column,
`table.column` is the real database object.

## Conventions

- **Entity set**: rectangle. **Relationship**: diamond. **Attribute**: ellipse joined by a line. A relationship's
  attributes hang off its diamond.
- **Primary key**: underlined, marked <u>key</u> below. Keys are codes or ids, never names.
- **(min,max)**: written next to each entity on each relationship line. It means "how many times **one** entity of
  this set takes part in this relationship". For example, USER (0,N) – hosts – (1,1) PLAN reads: each user hosts 0 to N
  plans, and each plan is hosted exactly once (it has exactly 1 host).
- **Derived attribute**: dashed ellipse, marked *(derived)*. It is computed from stored data and never stored.
- **Composite attribute**: an ellipse that branches into sub-ellipses, marked `name { part, part }`.
- **Detail entity**: the associative entity that replaces an M:N relationship (rule 5). It is a regular rectangle,
  linked by two 1:M relationships. Its key is made of the keys of both entities, and it holds the relationship's
  attributes.
- Entity names are singular nouns. Relationship names are verbs.

## Summary

| | Count | Source |
|---|---|---|
| Entity sets | 20 (10 regular + 10 detail entities) | the 20 tables in `public` |
| Relationships | 37, all 1:M or 1:1 (no M:N is left) | the 37 foreign keys between the 20 tables, one relationship each (the 38th, `users.user_id → auth.users`, points outside the model) |
| Weak entities / identifying relationships | none | no table is identified by its owner's key plus a partial key (see rule 6) |
| ISA hierarchies | none | no table specializes another |

## 1. Regular entity sets

### USER — a person on Squadle
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>user_id</u> | key | The person's code (equal to their Supabase Auth account id) | `users.user_id` |
| full_name { first_name, last_name } | composite | First and last name | `users.first_name`, `users.last_name` |
| email | | Unique email, lower case | `users.email` |
| phone | | Unique Israeli mobile number (friends find you by it) | `users.phone` |
| avatar_url | | Path of the profile photo | `users.avatar_url` |
| created_at | | When the account was made ("In the squad since") | `users.created_at` |
| tour_progress { main_tour_completed_at, plan_tour_completed_at, tour_offer { count, seen_at } } | composite | Product tour progress: when each tour was finished or skipped, and how many times the "Take the tour" card was shown and when it was last shown | `users.main_tour_completed_at`, `users.plan_tour_completed_at`, `users.tour_offer_count`, `users.tour_offer_seen_at` |
| friend_count | *(derived)* | Number of accepted friendships ("Your friends (N)") | count of FRIENDSHIP with status accepted |

### PLAN — a meetup that a host organizes
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>plan_id</u> | key | The plan's code | `plans.plan_id` |
| title | | The plan's name ("Friday drinks") | `plans.title` |
| when { plan_date, start_time } | composite | The date and time, if already decided (a time only with a date) | `plans.plan_date`, `plans.start_time` |
| location | | The place, if already decided | `plans.location` |
| visibility | | Who can see it: all friends, or chosen friends and squads (custom) | `plans.visibility` |
| status | | active or cancelled | `plans.status` |
| created_at | | When it was created | `plans.created_at` |
| location_poll { opened_at, closed_at } | composite | The place poll: when the host opened it and when it closed | `plans.location_poll_opened_at`, `plans.location_poll_closed_at` |
| is_past | *(derived)* | The date has passed (the plan moves to Memories) | `plan_date` compared with today |
| going_count | *(derived)* | Number of people going ("Going (N)") | count of PARTICIPATION with status confirmed |
| marked_count | *(derived)* | How many people marked when they're free ("2 of 4 marked") | count of distinct users in AVAILABILITY |
| best_time | *(derived)* | The times when the most people are free together | the overlap of the plan's AVAILABILITY windows |
| poll_state | *(derived)* | none / open / tied | from location_poll and the VOTE counts |

### FREE_SLOT — a time window when someone is free
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>slot_id</u> | key | The slot's code | `free_slots.slot_id` |
| time_window { slot_date, start_time, end_time } | composite | The day and the hours | `free_slots.slot_date`, `free_slots.start_time`, `free_slots.end_time` |
| note | | Short note ("beach?") | `free_slots.note` |
| visibility | | All friends, or chosen friends and squads (custom) | `free_slots.visibility` |
| created_at | | When it was marked | `free_slots.created_at` |
| free_together | *(derived)* | How many friends are free at the same time (the green overlap days) | the overlap with friends' FREE_SLOTs |

### FRIEND_GROUP — a private squad list ("Close Friends")
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>group_id</u> | key | The squad's code | `friend_groups.group_id` |
| name | | The squad's name (unique per owner) | `friend_groups.name` |
| created_at | | When it was created | `friend_groups.created_at` |

### INVITATION — a link inviting someone who isn't on Squadle yet
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>invitation_id</u> | key | The invitation's code | `invitations.invitation_id` |
| phone | | The invited phone number | `invitations.phone` |
| token | | The secret code in the link (/i/&lt;token&gt;) | `invitations.token` |
| created_at | | When it was sent (it's valid for 30 days) | `invitations.created_at` |

### NOTIFICATION — an item in the bell
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>notification_id</u> | key | The notification's code | `notifications.notification_id` |
| type | | What happened (friend_request, plan_invite, join_request, …) | `notifications.type` |
| created_at | | When it happened | `notifications.created_at` |
| read_at | | When it was read (empty: unread) | `notifications.read_at` |

### LOCATION_SUGGESTION — a place suggested for a plan
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>suggestion_id</u> | key | The suggestion's code | `plan_location_suggestions.suggestion_id` |
| location | | The suggested place | `plan_location_suggestions.location` |
| created_at | | When it was suggested | `plan_location_suggestions.created_at` |
| vote_count | *(derived)* | Number of votes in the poll | count of VOTE |

### AVAILABILITY — "Find a time": a window when someone is free for a plan
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>availability_id</u> | key | The window's code | `plan_availability.availability_id` |
| time_window { avail_date, start_time, end_time } | composite | The day and the hours | `plan_availability.avail_date`, `.start_time`, `.end_time` |
| created_at | | When it was marked | `plan_availability.created_at` |

### PHOTO — a photo in a plan's album
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>photo_id</u> | key | The photo's code | `plan_photos.photo_id` |
| file_url | | Path of the file in storage | `plan_photos.file_url` |
| caption | | Caption | `plan_photos.caption` |
| uploaded_at | | When it was added | `plan_photos.uploaded_at` |

### NOTE — a note in a plan's album
| Attribute | Kind | Meaning | Source |
|---|---|---|---|
| <u>note_id</u> | key | The note's code | `plan_notes.note_id` |
| body | | The text | `plan_notes.body` |
| created_at | | When it was written | `plan_notes.created_at` |

AVAILABILITY, LOCATION_SUGGESTION, PHOTO and NOTE are regular entities, not decompositions of an M:N between USER and
PLAN. Each one is a thing in itself: the same person can add many of them to the same plan, and each has its own code.

## 2. Detail entities (each replaces one M:N relationship)

| Detail entity | Replaces the M:N | Key (keys of both entities) | Relationship attributes it holds | Source |
|---|---|---|---|---|
| FRIENDSHIP | USER – befriends – USER (recursive) | <u>requester_id</u> + <u>addressee_id</u> (both USER keys, in their two roles) | status (pending / accepted / declined), created_at, responded_at | `friendships` (its pair is unique: `friendships_pair_uq`). The DSD also has the surrogate code `friendship_id` (see question 1) |
| MEMBERSHIP | FRIEND_GROUP – contains – USER | <u>group_id</u> + <u>user_id</u> | added_at | `friend_group_members` (`member_id` is the user) |
| PARTICIPATION | USER – takes part in – PLAN | <u>plan_id</u> + <u>user_id</u> | status (invited / requested / confirmed / declined / rejected / left), join_message, created_at, responded_at | `plan_participants` (unique `(plan_id, user_id)`). The DSD also has `participation_id` (see question 1) |
| VOTE | USER – votes for – LOCATION_SUGGESTION | <u>suggestion_id</u> + <u>user_id</u> | voted_at | `plan_location_votes` |
| SLOT_FRIEND_SHARE | FREE_SLOT – is shown to – USER | <u>slot_id</u> + <u>user_id</u> | — | `free_slot_visible_friends` |
| SLOT_SQUAD_SHARE | FREE_SLOT – is shown to – FRIEND_GROUP | <u>slot_id</u> + <u>group_id</u> | — | `free_slot_visible_groups` |
| PLAN_FRIEND_SHARE | PLAN – is shown to – USER | <u>plan_id</u> + <u>user_id</u> | — | `plan_visible_friends` |
| PLAN_SQUAD_SHARE | PLAN – is shown to – FRIEND_GROUP | <u>plan_id</u> + <u>group_id</u> | — | `plan_visible_groups` |
| LINK_PLAN_INVITE | INVITATION – invites to – PLAN | <u>invitation_id</u> + <u>plan_id</u> | — | `invitation_plans` |
| PENDING_PLAN_INVITE | FRIENDSHIP – holds back – PLAN | <u>requester_id</u> + <u>addressee_id</u> (the FRIENDSHIP key) + <u>plan_id</u> | — | `pending_plan_invites` |

## 3. Relationships

(min,max) is written next to each entity. Every detail entity takes part exactly once in each of its two
relationships, so it is always (1,1).

| # | Relationship (verb) | Side A (min,max) | Side B (min,max) | Reads | Source |
|---|---|---|---|---|---|
| R1 | hosts | USER (0,N) | PLAN (1,1) | Each user hosts 0..N plans; each plan has exactly 1 host | `plans.host_id` |
| R2 | marks | USER (0,N) | FREE_SLOT (1,1) | Each user marks 0..N free slots; each slot belongs to exactly 1 user | `free_slots.owner_id` |
| R3 | owns | USER (0,N) | FRIEND_GROUP (1,1) | Each user owns 0..N squads; each squad has exactly 1 owner | `friend_groups.owner_id` |
| R4 | sends | USER (0,N) | FRIENDSHIP (1,1) | Each user sends 0..N friend requests; each request is sent by exactly 1 user | `friendships.requester_id` |
| R5 | receives | USER (0,N) | FRIENDSHIP (1,1) | Each user receives 0..N friend requests; each is received by exactly 1 user | `friendships.addressee_id` |
| R6 | contains | FRIEND_GROUP (0,N) | MEMBERSHIP (1,1) | Each squad contains 0..N memberships; each membership is in exactly 1 squad | `friend_group_members.group_id` |
| R7 | lists | MEMBERSHIP (1,1) | USER (0,N) | Each membership lists exactly 1 user; each user is listed in 0..N squads | `friend_group_members.member_id` |
| R8 | shares slot | FREE_SLOT (0,N) | SLOT_FRIEND_SHARE (1,1) | Each slot is shared with 0..N chosen friends | `free_slot_visible_friends.slot_id` |
| R9 | sees slot | USER (0,N) | SLOT_FRIEND_SHARE (1,1) | Each user is chosen for 0..N slots | `free_slot_visible_friends.user_id` |
| R10 | shares slot with squad | FREE_SLOT (0,N) | SLOT_SQUAD_SHARE (1,1) | Each slot is shared with 0..N chosen squads | `free_slot_visible_groups.slot_id` |
| R11 | sees slot as squad | FRIEND_GROUP (0,N) | SLOT_SQUAD_SHARE (1,1) | Each squad is chosen for 0..N slots | `free_slot_visible_groups.group_id` |
| R12 | shares plan | PLAN (0,N) | PLAN_FRIEND_SHARE (1,1) | Each plan is shared with 0..N chosen friends | `plan_visible_friends.plan_id` |
| R13 | sees plan | USER (0,N) | PLAN_FRIEND_SHARE (1,1) | Each user is chosen for 0..N plans | `plan_visible_friends.user_id` |
| R14 | shares plan with squad | PLAN (0,N) | PLAN_SQUAD_SHARE (1,1) | Each plan is shared with 0..N chosen squads | `plan_visible_groups.plan_id` |
| R15 | sees plan as squad | FRIEND_GROUP (0,N) | PLAN_SQUAD_SHARE (1,1) | Each squad is chosen for 0..N plans | `plan_visible_groups.group_id` |
| R16 | includes | PLAN (0,N) | PARTICIPATION (1,1) | Each plan includes 0..N participations (the host isn't one: R1 says who hosts); each participation is in exactly 1 plan | `plan_participants.plan_id` |
| R17 | joins | USER (0,N) | PARTICIPATION (1,1) | Each user has 0..N participations; each participation is of exactly 1 user | `plan_participants.user_id` |
| R18 | offers | USER (0,N) | AVAILABILITY (1,1) | Each user offers 0..N free windows; each window is of exactly 1 user | `plan_availability.user_id` |
| R19 | collects | PLAN (0,N) | AVAILABILITY (1,1) | Each plan collects 0..N windows; each window is for exactly 1 plan | `plan_availability.plan_id` |
| R20 | suggests | USER (0,N) | LOCATION_SUGGESTION (1,1) | Each user suggests 0..N places; each place is suggested by exactly 1 user | `plan_location_suggestions.suggested_by` |
| R21 | receives place | PLAN (0,N) | LOCATION_SUGGESTION (1,1) | Each plan receives 0..N places; each place is for exactly 1 plan | `plan_location_suggestions.plan_id` |
| R22 | gets | LOCATION_SUGGESTION (0,N) | VOTE (1,1) | Each place gets 0..N votes; each vote is for exactly 1 place | `plan_location_votes.suggestion_id` |
| R23 | casts | USER (0,N) | VOTE (1,1) | Each user casts 0..N votes; each vote is by exactly 1 user | `plan_location_votes.user_id` |
| R24 | uploads | USER (0,N) | PHOTO (1,1) | Each user uploads 0..N photos; each photo has exactly 1 uploader | `plan_photos.uploaded_by` |
| R25 | holds photo | PLAN (0,N) | PHOTO (1,1) | Each plan holds 0..N photos; each photo is in exactly 1 plan | `plan_photos.plan_id` |
| R26 | writes | USER (0,N) | NOTE (1,1) | Each user writes 0..N notes; each note has exactly 1 author | `plan_notes.author_id` |
| R27 | holds note | PLAN (0,N) | NOTE (1,1) | Each plan holds 0..N notes; each note is in exactly 1 plan | `plan_notes.plan_id` |
| R28 | invites | USER (0,N) | INVITATION (1,1) | Each user sends 0..N invitations; each invitation has exactly 1 inviter | `invitations.inviter_id` |
| R29 | redeems — relationship attribute **used_at** | USER (0,1) | INVITATION (0,1) | Each user joined through 0..1 invitations; each invitation is used by 0..1 users | `invitations.used_by`, `invitations.used_at` |
| R30 | names plan | LINK_PLAN_INVITE (1,1) | PLAN (0,N) | Each link invite names exactly 1 plan; each plan is in 0..N link invites | `invitation_plans.plan_id` |
| R31 | carries | INVITATION (0,N) | LINK_PLAN_INVITE (1,1) | Each invitation carries 0..N plans | `invitation_plans.invitation_id` |
| R32 | waits on | FRIENDSHIP (0,N) | PENDING_PLAN_INVITE (1,1) | Each friend request holds back 0..N plan invites until it's accepted | `pending_plan_invites.friendship_id` |
| R33 | targets | PENDING_PLAN_INVITE (1,1) | PLAN (0,N) | Each waiting invite is to exactly 1 plan | `pending_plan_invites.plan_id` |
| R34 | notifies | USER (0,N) | NOTIFICATION (1,1) | Each user gets 0..N notifications; each has exactly 1 recipient | `notifications.recipient_id` |
| R35 | triggers | USER (0,N) | NOTIFICATION (0,1) | Each user triggers 0..N notifications; each has 0..1 actors | `notifications.actor_id` |
| R36 | concerns request | FRIENDSHIP (0,N) | NOTIFICATION (0,1) | Each friend request is the subject of 0..N notifications; each notification is about 0..1 requests | `notifications.friendship_id` |
| R37 | concerns plan | PLAN (0,N) | NOTIFICATION (0,1) | Each plan is the subject of 0..N notifications; each notification is about 0..1 plans | `notifications.plan_id` |

R29 note: the database allows one user to use several invitations, but the sign-up flow uses at most one, once
(`private.accept_invitation`). So USER is (0,1). See question 4.

## 4. What the model leaves out on purpose

- **Foreign keys** (`host_id`, `owner_id`, `plan_id` in child tables, and so on): each one is a relationship above,
  not an attribute (rule 4). Exception: in a detail entity, the keys of the two entities are its key (rule 5).
- **Surrogate codes of detail entities** (`friendships.friendship_id`, `plan_participants.participation_id`): these are
  implementation details in the DSD. In the ERD the detail entity is identified by the two keys (question 1).
- **`auth.users`**: Supabase's login accounts, outside the model. `users.user_id` equals their id.
- **Storage bucket `plan-photos`**: the files themselves. PHOTO.file_url is the path to the file.

## 5. Open questions (please check against the course material)

1. **The keys of FRIENDSHIP and PARTICIPATION.** In the real database these two tables have a surrogate code
   (`friendship_id`, `participation_id`), plus a unique constraint on the pair of users / on (plan, user).
   Rule 5 says the key of a detail entity is made of the keys of both entities.
   - **Recommended:** in the ERD, the key is the pair (as written above), and the surrogate code appears only in the
     DSD as an implementation choice. Nothing changes in the database.
   - Alternative: change the database to drop the surrogate codes. This is a bigger change, it touches the real
     data, and `friendship_id` is used by notifications and pending invites. Not recommended.
2. **The (min,max) convention.** I wrote the number next to the entity it describes: how many times one entity of
   that set takes part. Some courses put the number on the other side ("look across"). Which one did your course teach?
3. **Detail entities are drawn as regular rectangles**, joined by regular diamonds, as in rule 5. Some courses draw
   them as weak entities (double rectangle, double diamonds) because their key comes from their owners. Which one is
   right for your course?
4. **R29 redeems**: (0,1) on USER by the system's behavior, even though the database doesn't enforce it. Or should it be
   (0,N), exactly as the database allows?

## 6. Checklist — the 10 course rules

| # | Rule | How the model meets it |
|---|---|---|
| 1 | Entity = rectangle, relationship = diamond, attribute = ellipse with a line; relationship attributes on the diamond | 20 rectangles and 37 diamonds. Attributes are ellipses. The only relationship attribute on a 1:M relationship (`used_at`) hangs off the diamond R29. The attributes of the M:N relationships live in their detail entities (rule 5). |
| 2 | Keys underlined; codes/ids, never names | Every key is an `…_id` code (or a pair of codes, for detail entities). Unique names, emails and phones (`friend_groups.name`, `users.email`, `users.phone`) are not keys. |
| 3 | (min,max) next to each entity on each line; plain lines, no arrows / crow's feet / double lines for participation | Every relationship in section 3 has (min,max) on both sides. The 3D page draws plain lines only. |
| 4 | No foreign keys | None of the 37 foreign-key columns is an attribute: each one is a relationship (section 4). |
| 5 | Every M:N → two 1:M through a detail entity holding its attributes, keyed by both keys | All 10 M:N relationships in the database are decomposed (section 2), with status/dates/messages on the detail entities. No M:N diamond remains. |
| 6 | Weak entity = double rectangle, identifying relationship = double diamond, key = owner key + partial key | The database has no weak entity: no table is identified by an owner's key plus a partial key. The shape appears only in the legend (unless question 3 makes the detail entities weak). |
| 7 | ISA = triangle, no cardinality, the subtype inherits the key | The database has no specialization (no ISA). The shape isn't drawn. |
| 8 | Derived = dashed, not stored; composite branched; only attributes that matter | 8 derived attributes (friend_count, is_past, going_count, marked_count, best_time, poll_state, free_together, vote_count; all computed in queries or the app, none stored). Composite: full_name, when, location_poll, time_window ×2, tour_progress (with tour_offer inside). Every attribute is a real column the app uses. |
| 9 | Entities are nouns, relationships are verbs | USER, PLAN, MEMBERSHIP, … / hosts, marks, owns, sends, joins, votes… |
| 10 | Matches the real database; nothing invented | Every table is an entity, every foreign key is a relationship, and every other column is an attribute, with its source next to it. The derived attributes are values the app really computes (how each one is computed is listed next to it). The 3D page reads the model from one data file, and a check script compares it with `docs/schema.json` column by column, so the two can't drift apart. |
