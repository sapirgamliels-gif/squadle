-- =====================================================================
-- Squadle — a one-line description on every table, read by docs/schema.json
-- (supabase/schema-json.sh) for the ERD page planned for later (DECISIONS: Later)
-- =====================================================================
comment on table public.users                      is 'People on Squadle: name, unique email and phone, photo. One row per auth account.';
comment on table public.friendships                is 'A friend request between two people and its answer (pending, accepted, declined).';
comment on table public.friend_groups              is 'A private list of friends owned by one person (e.g. "Close Friends"). Members don''t see it.';
comment on table public.friend_group_members       is 'Who is on each private Friend Group list.';
comment on table public.free_slots                 is 'A time window when someone is free, shown on friends'' calendars.';
comment on table public.free_slot_visible_groups   is 'For a free slot shown to chosen people: the Friend Groups who see it.';
comment on table public.free_slot_visible_friends  is 'For a free slot shown to chosen people: the friends who see it.';
comment on table public.plans                      is 'A plan (meetup): title, and optionally date, time and place. Created by its host.';
comment on table public.plan_visible_groups        is 'For a plan shown to chosen people: the Friend Groups who see it.';
comment on table public.plan_visible_friends       is 'For a plan shown to chosen people: the friends who see it.';
comment on table public.plan_participants          is 'Each person''s place in a plan: invited, asking to join (with a message), going, declined, rejected or left.';
comment on table public.plan_photos                is 'Photos in a plan''s album, added by the people who went.';
comment on table public.plan_notes                 is 'Shared notes in a plan''s album.';
comment on table public.notifications              is 'In-app notifications (the bell), written by database triggers.';
comment on table public.pending_plan_invites       is 'A plan invite waiting for a friend request to be accepted.';
comment on table public.plan_availability          is '"Find a time": when someone in a plan is free for it. The overlap is computed, not stored.';
comment on table public.plan_location_suggestions  is 'Places suggested for a plan by the people in it.';
comment on table public.plan_location_votes        is 'Votes in a plan''s location poll: one per person per plan.';
comment on table public.invitations                is 'A personal link inviting someone not on Squadle yet, by phone number. Valid 30 days.';
comment on table public.invitation_plans           is 'Plans to invite someone to once they join through an invitation link.';
