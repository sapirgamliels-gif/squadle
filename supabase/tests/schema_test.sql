-- Database tests for the approved DSD (docs/DSD.md).
-- Run on plain PostgreSQL after 00_supabase_stub.sql and the migrations.
-- Every statement after a line "EXPECT ERR …" must fail; everything else must succeed.
\set ON_ERROR_STOP 0
\set a '''00000000-0000-0000-0000-0000000000a1'''
\set b '''00000000-0000-0000-0000-0000000000b1'''
\set c '''00000000-0000-0000-0000-0000000000c1'''
\set d '''00000000-0000-0000-0000-0000000000d1'''

\echo '=== SIGN-UP'
insert into auth.users (id, email, raw_user_meta_data) values
 (:a, 'Ana@X.com', '{"first_name":" Ana ","last_name":"Levi","phone":"+972 50-111-1111"}'),
 (:b, 'ben@x.com', '{"first_name":"Ben","last_name":"Cohen","phone":"0502222222"}'),
 (:c, 'chen@x.com', '{"first_name":"Chen","last_name":"Bar","phone":"050-333-3333"}'),
 (:d, 'dana@x.com', '{"first_name":"Dana","last_name":"Gil","phone":"0504444444"}');
select first_name, last_name, email, phone from users order by phone;
\echo 'EXPECT ERR phone taken (another format of the same number)'
insert into auth.users (id, email, raw_user_meta_data) values
 (gen_random_uuid(), 'e@x.com', '{"first_name":"E","last_name":"E","phone":"972502222222"}');
\echo 'EXPECT ERR bad phone'
insert into auth.users (id, email, raw_user_meta_data) values
 (gen_random_uuid(), 'f@x.com', '{"first_name":"F","last_name":"F","phone":"12345"}');
\echo 'EXPECT ERR missing name'
insert into auth.users (id, email, raw_user_meta_data) values
 (gen_random_uuid(), 'g@x.com', '{"first_name":"","last_name":"G","phone":"0505555555"}');
set role anon;
select is_phone_registered('050 222 2222') as taken, is_phone_registered('0509999999') as free;
\echo 'EXPECT ERR guests read no tables'
select count(*) from users;
\echo 'EXPECT ERR guests can not search'
select * from search_user_by_phone('0502222222');
reset role;

\echo '=== PROFILE'
set role authenticated;
set request.jwt.claim.sub = :a;
select first_name, email, phone from my_profile();
\echo '--- strangers are invisible'
select count(*) as visible_users from users;
\echo 'EXPECT ERR others'' email and phone are not readable'
select email from users;
update users set phone = '052-123-4567', first_name = 'Anna' where user_id = auth.uid();
select first_name, phone from my_profile();
\echo 'EXPECT ERR phone taken on update'
update users set phone = '0502222222' where user_id = auth.uid();
\echo 'EXPECT ERR email is not editable here'
update users set email = 'x@x.com' where user_id = auth.uid();
update users set first_name = 'Hacked' where user_id = :b;
select count(*) as hacked from users where first_name = 'Hacked';

\echo '=== FRIENDS'
select first_name, relation from search_user_by_phone('+972-50-222-2222');
select count(*) as partial_match from search_user_by_phone('050222');
select send_friend_request(:b) as a_to_b;
select send_friend_request(:b) as again;
\echo 'EXPECT ERR yourself'
select send_friend_request(:a);
\echo 'EXPECT ERR insert as someone else'
insert into friendships (requester_id, addressee_id) values (:c, :d);
\echo 'EXPECT ERR the requester can not accept their own request'
update friendships set status = 'accepted' where requester_id = :a;
select status from friendships where requester_id = :a;
set request.jwt.claim.sub = :b;
select first_name, relation from search_user_by_phone('0521234567');
select type, actor_id = :a as from_ana from notifications;
\echo '--- Ben declines; Ana still sees "sent"; Ben later sends his own request'
update friendships set status = 'declined' where addressee_id = auth.uid();
set request.jwt.claim.sub = :a;
select relation from search_user_by_phone('0502222222');
select send_friend_request(:b) as ana_resends;
set request.jwt.claim.sub = :b;
select send_friend_request(:a) as ben_sends;
set request.jwt.claim.sub = :a;
select send_friend_request(:b) as ana_accepts_by_adding;
select type from notifications order by notification_id;
\echo '--- Ana↔Chen and Ben↔Chen friends too; Dana stays a stranger'
select send_friend_request(:c);
set request.jwt.claim.sub = :c;
update friendships set status = 'accepted' where addressee_id = auth.uid();
select send_friend_request(:b);
set request.jwt.claim.sub = :b;
update friendships set status = 'accepted' where addressee_id = auth.uid() and status = 'pending';
\echo 'EXPECT ERR an answer is final'
update friendships set status = 'declined' where addressee_id = auth.uid();
select count(*) as bens_friendships from friendships where status = 'accepted';

\echo '=== FRIEND GROUPS (private)'
set request.jwt.claim.sub = :a;
insert into friend_groups (owner_id, name) values (auth.uid(), 'Close Friends');
insert into friend_group_members select group_id, :b from friend_groups where name = 'Close Friends';
\echo 'EXPECT ERR only friends join a group'
insert into friend_group_members select group_id, :d from friend_groups where name = 'Close Friends';
\echo 'EXPECT ERR duplicate group name'
insert into friend_groups (owner_id, name) values (auth.uid(), 'Close Friends');
\echo 'EXPECT ERR a group for someone else'
insert into friend_groups (owner_id, name) values (:b, 'Mine');
set request.jwt.claim.sub = :b;
select count(*) as ben_sees_anas_groups from friend_groups;
select count(*) as ben_sees_memberships from friend_group_members;

\echo '=== FREE TIME'
set request.jwt.claim.sub = :a;
select save_free_slot(null, current_date + 2, '18:00', '21:00', 'drinks?', 'all_friends') is not null as all_friends_slot;
select save_free_slot(null, current_date + 3, '10:00', '12:00', null, 'custom',
       array(select group_id from friend_groups where name = 'Close Friends'), '{}') is not null as group_slot;
\echo 'EXPECT ERR overlapping free time'
select save_free_slot(null, current_date + 2, '20:00', '22:00', null, 'all_friends');
select save_free_slot(null, current_date + 2, '21:00', '22:00', null, 'all_friends') is not null as touching_is_fine;
\echo 'EXPECT ERR in the past'
select save_free_slot(null, current_date - 1, '10:00', '11:00', null, 'all_friends');
\echo 'EXPECT ERR end before start'
select save_free_slot(null, current_date + 4, '11:00', '10:00', null, 'all_friends');
\echo 'EXPECT ERR custom with nobody'
select save_free_slot(null, current_date + 4, '10:00', '11:00', null, 'custom');
\echo 'EXPECT ERR a stranger in the audience'
select save_free_slot(null, current_date + 5, '10:00', '11:00', null, 'custom', '{}', array[:d]::uuid[]);
select count(*) as visible_after_failed_save from free_slots where slot_date = current_date + 5;
set request.jwt.claim.sub = :b;
select slot_date - current_date as day, start_time from free_slots order by 1, 2;
set request.jwt.claim.sub = :c;
select slot_date - current_date as day, start_time from free_slots order by 1, 2;
set request.jwt.claim.sub = :d;
select count(*) as dana_sees from free_slots;
\echo '--- live group: Ana adds Chen to Close Friends, Chen now sees the group slot'
set request.jwt.claim.sub = :a;
insert into friend_group_members select group_id, :c from friend_groups where name = 'Close Friends';
set request.jwt.claim.sub = :c;
select slot_date - current_date as day from free_slots order by 1;
\echo 'EXPECT ERR editing someone else''s slot (no row, raises)'
select save_free_slot((select min(slot_id) from free_slots), current_date + 6, '10:00', '11:00', null, 'all_friends');

\echo '=== PLANS'
set request.jwt.claim.sub = :a;
select create_plan('Pizza night') is not null as title_only;
select create_plan('Hike', current_date + 7, '08:00', 'Carmel', 'custom', '{}', array[:b]::uuid[],
                   '{}', array[:c]::uuid[]) is not null as custom_plan;
\echo 'EXPECT ERR a time without a date'
select create_plan('Bad', null, '10:00');
\echo 'EXPECT ERR in the past'
select create_plan('Old', current_date - 1);
\echo 'EXPECT ERR inviting a stranger'
select create_plan('Party', null, null, null, 'all_friends', '{}', '{}', '{}', array[:d]::uuid[]);
select title, (select count(*) from plan_participants pp where pp.plan_id = p.plan_id) as people
  from plans p order by plan_id;
\echo '--- Ben: sees Pizza (all friends) and Hike (custom: him); Chen: Pizza and Hike (invited); Dana: none'
set request.jwt.claim.sub = :b;
select title from plans order by plan_id;
select count(*) as ben_sees_pending_invite from plan_participants where status = 'invited';
set request.jwt.claim.sub = :c;
select title from plans order by plan_id;
select type from notifications where type = 'plan_invite';
set request.jwt.claim.sub = :d;
select count(*) as dana_sees_plans from plans;
\echo '--- Ben can''t edit Ana''s plan (no rows change)'
set request.jwt.claim.sub = :b;
update plans set title = 'Mine now';
select count(*) as renamed from plans where title = 'Mine now';
\echo 'EXPECT ERR only the host invites'
insert into plan_participants (plan_id, user_id, status)
  select plan_id, :c, 'invited' from plans where title = 'Pizza night';
\echo 'EXPECT ERR participants can''t be deleted'
delete from plan_participants where user_id = auth.uid();

\echo '=== JOIN REQUESTS'
select request_to_join((select plan_id from plans where title = 'Pizza night'), 'Can I bring dessert?') is not null as ben_asks;
select request_to_join((select plan_id from plans where title = 'Pizza night'), '  I''ll bring drinks ') is not null as ben_changes_message;
select join_message from plan_participants where user_id = auth.uid();
\echo 'EXPECT ERR the message is short'
select request_to_join((select plan_id from plans where title = 'Pizza night'), repeat('x', 201));
\echo 'EXPECT ERR Ben can''t approve himself'
update plan_participants set status = 'confirmed' where user_id = auth.uid();
set request.jwt.claim.sub = :d;
\echo 'EXPECT ERR Dana can''t ask to join a plan she can''t see'
select request_to_join((select plan_id from plans where host_id = :a order by plan_id limit 1));
set request.jwt.claim.sub = :a;
select pp.status, pp.join_message from plan_participants pp where pp.user_id = :b;
\echo 'EXPECT ERR the host can''t write the asker''s message'
update plan_participants set join_message = 'hi' where user_id = :b and status = 'requested';
select type from notifications where type = 'join_request';
update plan_participants set status = 'rejected'
 where user_id = :b and plan_id = (select plan_id from plans where title = 'Pizza night');
set request.jwt.claim.sub = :b;
select type from notifications where type = 'join_rejected';
select request_to_join((select plan_id from plans where title = 'Pizza night')) is not null as ben_asks_again;
select join_message is null as old_message_gone from plan_participants
 where user_id = auth.uid() and plan_id = (select plan_id from plans where title = 'Pizza night');
set request.jwt.claim.sub = :a;
update plan_participants set status = 'confirmed'
 where user_id = :b and plan_id = (select plan_id from plans where title = 'Pizza night');
\echo '--- Chen accepts the Hike invite; Ben (custom-visible) sees Chen confirmed but not pending ones'
set request.jwt.claim.sub = :c;
update plan_participants set status = 'confirmed'
 where user_id = auth.uid() and plan_id = (select plan_id from plans where title = 'Hike');
set request.jwt.claim.sub = :b;
select p.title, pp.status, u.first_name from plan_participants pp
  join plans p using (plan_id) join users u using (user_id) order by 1, 3;
\echo 'EXPECT ERR the host can''t leave'
set request.jwt.claim.sub = :a;
update plan_participants set status = 'left'
 where user_id = auth.uid() and plan_id = (select plan_id from plans where title = 'Hike');
\echo '--- Chen leaves Hike, host is notified; Chen asks to join again'
set request.jwt.claim.sub = :c;
update plan_participants set status = 'left'
 where user_id = auth.uid() and plan_id = (select plan_id from plans where title = 'Hike');
select request_to_join((select plan_id from plans where title = 'Hike')) is not null as chen_asks_again;
\echo '--- asking twice while pending stays one request'
select request_to_join((select plan_id from plans where title = 'Hike')) is null as should_be_false;
set request.jwt.claim.sub = :a;
select type from notifications where type in ('participant_left') ;

\echo '=== PLAN UPDATES AND CANCEL'
\echo '--- a new place notifies confirmed Ben once; a new title does not'
update plans set location = 'Pizza place' where title = 'Pizza night';
update plans set title = 'Pizza party' where title = 'Pizza night';
update plans set title = 'Pizza night' where title = 'Pizza party';
update plans set title = 'Big hike' where title = 'Hike';
set request.jwt.claim.sub = :b;
select count(*) as ben_pizza_updates from notifications n join plans p using (plan_id)
 where n.type = 'plan_updated' and p.title = 'Pizza night';
set request.jwt.claim.sub = :a;
set request.jwt.claim.sub = :a;
update plans set status = 'cancelled' where title = 'Big hike';
\echo 'EXPECT ERR a cancelled plan stays cancelled'
update plans set status = 'active' where title = 'Big hike';
set request.jwt.claim.sub = :c;
select type from notifications where type = 'plan_cancelled';
select count(*) as chen_sees_cancelled_plan_he_only_requested from plans where title = 'Big hike';
set request.jwt.claim.sub = :b;
select status from plans where title = 'Big hike';
\echo 'EXPECT ERR no joining a cancelled plan'
select request_to_join((select plan_id from plans where title = 'Big hike'));

\echo '=== ALBUM'
set request.jwt.claim.sub = :a;
select create_plan('Coffee today', current_date) is not null;
select create_plan('Coffee tomorrow', current_date + 1) is not null;
insert into plan_notes (plan_id, author_id, body)
  select plan_id, auth.uid(), 'So fun' from plans where title = 'Coffee today';
\echo 'EXPECT ERR the album opens on the plan''s date'
insert into plan_notes (plan_id, author_id, body)
  select plan_id, auth.uid(), 'Early' from plans where title = 'Coffee tomorrow';
\echo 'EXPECT ERR a plan with no date has no album'
insert into plan_notes (plan_id, author_id, body)
  select plan_id, auth.uid(), 'No date' from plans where title = 'Pizza night';
insert into plan_photos (plan_id, uploaded_by, file_url)
  select plan_id, auth.uid(), plan_id || '/' || auth.uid() || '/1.jpg' from plans where title = 'Coffee today';
set request.jwt.claim.sub = :b;
select count(*) as ben_sees_notes_of_plan_he_isnt_in from plan_notes;
\echo 'EXPECT ERR not a participant'
insert into plan_notes (plan_id, author_id, body)
  select plan_id, auth.uid(), 'Hi' from plans where title = 'Coffee today';
\echo '--- storage: Ben can''t upload into the album; Ana can, in her own folder'
\echo 'EXPECT ERR storage upload by a non-participant'
insert into storage.objects (bucket_id, name)
  select 'plan-photos', plan_id || '/' || auth.uid() || '/x.jpg' from plans where title = 'Coffee today';
\echo '--- Ana uploads into her own folder'
set request.jwt.claim.sub = :a;
insert into storage.objects (bucket_id, name)
  select 'plan-photos', plan_id || '/' || auth.uid() || '/x.jpg' from plans where title = 'Coffee today';
\echo 'EXPECT ERR storage upload into someone else''s folder'
insert into storage.objects (bucket_id, name)
  select 'plan-photos', plan_id || '/' || :b || '/y.jpg' from plans where title = 'Coffee today';
\echo '--- Ana sees 1 photo file; Ben sees none'
select count(*) as ana_sees_photo_files from storage.objects;
set request.jwt.claim.sub = :b;
select count(*) as ben_sees_photo_files from storage.objects;
set request.jwt.claim.sub = :a;

\echo '=== FRIENDSHIP ENDS'
\echo '--- Ana invites Ben to a new plan, Ben asked to join Pizza (already confirmed there)'
select create_plan('Movie', null, null, null, 'custom', '{}', array[:b]::uuid[], '{}', array[:b]::uuid[]) is not null;
set request.jwt.claim.sub = :b;
delete from friendships where :a in (requester_id, addressee_id);
set request.jwt.claim.sub = :a;
select title, pp.status from plan_participants pp join plans p using (plan_id)
 where pp.user_id = :b order by 1;
select count(*) as ben_in_groups from friend_group_members where member_id = :b;
select count(*) as ben_in_visibility from plan_visible_friends where user_id = :b;
set request.jwt.claim.sub = :b;
select title from plans order by plan_id;

\echo '=== NOTIFICATIONS'
set request.jwt.claim.sub = :c;
update notifications set read_at = now();
select count(*) filter (where read_at is null) as unread, count(*) as total from notifications;
\echo 'EXPECT ERR notifications are written only by the database'
insert into notifications (recipient_id, type, plan_id) values (:c, 'plan_invite', 1);
\echo 'EXPECT ERR only read_at can change'
update notifications set type = 'friend_request';
reset role;

\echo '=== SAVE FRIEND GROUP'
set role authenticated;
set request.jwt.claim.sub = :c;
select save_friend_group(null, ' Hikers ', array[:b]::uuid[]) is not null as created;
select g.name, count(m.member_id) from friend_groups g left join friend_group_members m using (group_id) group by 1;
select save_friend_group((select group_id from friend_groups where name = 'Hikers'), 'Hike crew', '{}') is not null as renamed_emptied;
select g.name, count(m.member_id) from friend_groups g left join friend_group_members m using (group_id) group by 1;
\echo 'EXPECT ERR same name twice'
select save_friend_group(null, 'Hike crew');
\echo 'EXPECT ERR empty name'
select save_friend_group(null, '  ');
\echo 'EXPECT ERR a stranger as member'
select save_friend_group((select group_id from friend_groups where name = 'Hike crew'), 'Hike crew', array[:d]::uuid[]);
reset role;

\echo '=== INVITE SOMEONE WHO ISN''T A FRIEND YET'
\set e '''00000000-0000-0000-0000-0000000000e1'''
\set f '''00000000-0000-0000-0000-0000000000f1'''
\set g '''00000000-0000-0000-0000-0000000000a2'''
\set h '''00000000-0000-0000-0000-0000000000a3'''
insert into auth.users (id, email, raw_user_meta_data) values
 (:e, 'eli@x.com', '{"first_name":"Eli","last_name":"E","phone":"0506000001"}'),
 (:f, 'fay@x.com', '{"first_name":"Fay","last_name":"F","phone":"0506000002"}'),
 (:g, 'gil@x.com', '{"first_name":"Gil","last_name":"G","phone":"0506000003"}'),
 (:h, 'hod@x.com', '{"first_name":"Hod","last_name":"H","phone":"0506000004"}');
set role authenticated;
set request.jwt.claim.sub = :h;
select send_friend_request(:e) as hod_asks_eli;
set request.jwt.claim.sub = :e;
select create_plan('Picnic', p_new_friend_ids => array[:f, :g]::uuid[]) as picnic \gset
select f.addressee_id = :f as to_fay, count(*) from pending_plan_invites w join friendships f using (friendship_id) group by 1 order by 1;
\echo '--- someone who already asked me: friends right away, invited right away'
select invite_new_friend(:picnic, :h) as hod;
select send_friend_request(:h) as eli_and_hod;
set request.jwt.claim.sub = :f;
select count(*) as fay_sees_picnic_before from plans where plan_id = :picnic;
select count(*) as fay_participations_before from plan_participants where plan_id = :picnic;
\echo 'EXPECT ERR only the host invites'
select invite_new_friend(:picnic, :g);
\echo 'EXPECT ERR no waiting invites by hand'
insert into pending_plan_invites values ((select friendship_id from friendships where addressee_id = :f), :picnic);
\echo '--- Fay accepts: the invite arrives'
update friendships set status = 'accepted' where addressee_id = :f;
select status from plan_participants where plan_id = :picnic and user_id = :f;
select type from notifications where recipient_id = :f order by notification_id;
select count(*) as fay_sees_picnic_after from plans where plan_id = :picnic;
\echo '--- Gil declines: no invite'
set request.jwt.claim.sub = :g;
update friendships set status = 'declined' where addressee_id = :g;
select count(*) as gil_participations from plan_participants where plan_id = :picnic;
set request.jwt.claim.sub = :e;
select count(*) as waiting_left from pending_plan_invites;
\echo '--- a plan cancelled before the answer: no invite'
select create_plan('Movie') as movie \gset
reset role;
delete from friendships where :h in (requester_id, addressee_id);
set role authenticated;
set request.jwt.claim.sub = :e;
select invite_new_friend(:movie, :h) as hod_again;
update plans set status = 'cancelled' where plan_id = :movie;
set request.jwt.claim.sub = :h;
update friendships set status = 'accepted' where addressee_id = :h;
select count(*) as hod_in_movie from plan_participants where plan_id = :movie and user_id = :h;
reset role;

\echo '=== EVERYONE IN A PLAN SEES ITS INVITEES'
-- Eli hosts Picnic: Fay is invited (from above), Hod is invited. Fay sees Hod's invite.
set role authenticated;
set request.jwt.claim.sub = :f;
select u.first_name, pp.status from plan_participants pp join users u using (user_id)
 where pp.plan_id = :picnic order by 1;
reset role;

\echo '=== FIND A TIME'
set role authenticated;
set request.jwt.claim.sub = :e;
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :e, current_date + 3, '18:00', '22:00');
\echo 'EXPECT ERR overlapping marks'
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :e, current_date + 3, '21:00', '23:00');
\echo 'EXPECT ERR not in the past (checked on insert, no CHECK with current_date)'
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :e, current_date - 1, '18:00', '22:00');
\echo 'EXPECT ERR end after start'
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :e, current_date + 4, '22:00', '18:00');
set request.jwt.claim.sub = :f;
-- Fay (invited, not yet answered) marks; "all day" is 00:00–24:00
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :f, current_date + 3, '00:00', '24:00'), (:picnic, :f, current_date + 5, '10:00', '12:00');
\echo 'EXPECT ERR as someone else'
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :e, current_date + 6, '10:00', '12:00');
select u.first_name, a.start_time, a.end_time from plan_availability a join users u using (user_id)
 where a.plan_id = :picnic order by 1, 2;
set request.jwt.claim.sub = :g;
\echo '--- Gil is not in the plan: sees no marks, can''t mark'
select count(*) as gil_sees from plan_availability;
\echo 'EXPECT ERR not in the plan'
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :g, current_date + 3, '18:00', '22:00');
set request.jwt.claim.sub = :e;
select type, count(*) from notifications where recipient_id = :e and type = 'availability_marked' group by 1;
\echo '--- the host picks: marking closes, everyone in the plan hears'
update plans set plan_date = current_date + 3, start_time = '19:30' where plan_id = :picnic;
set request.jwt.claim.sub = :f;
select count(*) as fay_heard from notifications where recipient_id = :f and type = 'plan_updated';
\echo 'EXPECT ERR marking is closed'
insert into plan_availability (plan_id, user_id, avail_date, start_time, end_time)
values (:picnic, :f, current_date + 7, '10:00', '12:00');
delete from plan_availability where user_id = :f;
select count(*) as fay_marks_kept from plan_availability where user_id = :f;
reset role;

\echo '=== LOCATION SUGGESTIONS AND POLL'
set role authenticated;
set request.jwt.claim.sub = :f;
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:picnic, :f, ' The park ');
\echo 'EXPECT ERR the same place twice'
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:picnic, :f, 'the park');
set request.jwt.claim.sub = :e;
\echo 'EXPECT ERR a poll needs 2 suggestions'
update plans set location_poll_opened_at = now() where plan_id = :picnic;
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:picnic, :e, 'The beach');
select type, count(*) from notifications where recipient_id = :e and type = 'location_suggested' group by 1;
set request.jwt.claim.sub = :f;
\echo '--- only the host opens the poll (RLS: no rows change)'
with u as (update plans set location_poll_opened_at = now() where plan_id = :picnic returning 1) select count(*) as fay_opened from u;
\echo 'EXPECT ERR no voting before the poll opens'
select vote_location((select suggestion_id from plan_location_suggestions where location = 'The park'));
set request.jwt.claim.sub = :e;
update plans set location_poll_opened_at = now() where plan_id = :picnic;
set request.jwt.claim.sub = :f;
select count(*) as fay_heard_poll from notifications where recipient_id = :f and type = 'location_poll';
select vote_location((select suggestion_id from plan_location_suggestions where location = 'The park'));
select vote_location((select suggestion_id from plan_location_suggestions where location = 'The beach'));
\echo 'EXPECT ERR one vote per person'
insert into plan_location_votes values ((select suggestion_id from plan_location_suggestions where location = 'The park'), :f);
set request.jwt.claim.sub = :e;
\echo '--- once the poll is out the group decides'
\echo 'EXPECT ERR the host can''t set the place while everyone votes'
update plans set location = 'The park' where plan_id = :picnic;
\echo 'EXPECT ERR no new suggestions during the poll'
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:picnic, :e, 'The roof');
\echo 'EXPECT ERR no removed suggestions during the poll'
delete from plan_location_suggestions where location = 'The park';
\echo 'EXPECT ERR the poll ends only through the database'
update plans set location_poll_closed_at = now() where plan_id = :picnic;
set request.jwt.claim.sub = :f;
\echo 'EXPECT ERR only the host ends the poll'
select end_location_poll(:picnic);
\echo '--- the host votes like everyone; now everyone in the plan voted: the most votes wins by itself'
set request.jwt.claim.sub = :e;
select vote_location((select suggestion_id from plan_location_suggestions where location = 'The beach'));
select location, location_poll_opened_at is null as poll_closed from plans where plan_id = :picnic;
reset role;
\echo '--- everyone in the plan hears, the host too, from no one; no extra "plan updated"'
select u.first_name, n.actor_id is null as by_no_one from notifications n join users u on u.user_id = n.recipient_id
 where n.type = 'location_decided' and n.plan_id = :picnic order by 1;
select count(*) as fay_plan_updated from notifications where type = 'plan_updated' and plan_id = :picnic and recipient_id = :f;
set role authenticated;
set request.jwt.claim.sub = :f;
\echo 'EXPECT ERR the poll is closed'
select vote_location((select suggestion_id from plan_location_suggestions where location = 'The park'));
\echo 'EXPECT ERR no suggestions once there''s a place'
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:picnic, :f, 'Somewhere');

\echo '--- a tie: the host picks between the tied places'
set request.jwt.claim.sub = :e;
select create_plan('Dinner', p_invite_friend_ids => array[:f]::uuid[]) as dinner \gset
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:dinner, :e, 'Sushi'), (:dinner, :e, 'Tacos'), (:dinner, :e, 'Pasta');
update plans set location_poll_opened_at = now() where plan_id = :dinner;
select vote_location((select suggestion_id from plan_location_suggestions where plan_id = :dinner and location = 'Sushi'));
set request.jwt.claim.sub = :f;
select vote_location((select suggestion_id from plan_location_suggestions where plan_id = :dinner and location = 'Tacos'));
select location is null as no_place, location_poll_closed_at is not null as tied from plans where plan_id = :dinner;
\echo 'EXPECT ERR no votes after a tie'
select vote_location((select suggestion_id from plan_location_suggestions where plan_id = :dinner and location = 'Sushi'));
set request.jwt.claim.sub = :e;
select count(*) as eli_heard_tie from notifications where type = 'location_tie' and plan_id = :dinner;
\echo 'EXPECT ERR not a tied place'
update plans set location = 'Pasta' where plan_id = :dinner;
update plans set location = 'Tacos' where plan_id = :dinner;
select location, location_poll_opened_at is null and location_poll_closed_at is null as poll_gone from plans where plan_id = :dinner;
set request.jwt.claim.sub = :f;
select count(*) as fay_heard_decided from notifications where type = 'location_decided' and plan_id = :dinner;

\echo '--- the host ends the poll early'
set request.jwt.claim.sub = :e;
select create_plan('Lunch', p_invite_friend_ids => array[:f]::uuid[]) as lunch \gset
insert into plan_location_suggestions (plan_id, suggested_by, location) values (:lunch, :e, 'Falafel'), (:lunch, :e, 'Hummus');
update plans set location_poll_opened_at = now() where plan_id = :lunch;
select vote_location((select suggestion_id from plan_location_suggestions where plan_id = :lunch and location = 'Hummus'));
select end_location_poll(:lunch);
select location from plans where plan_id = :lunch;
\echo 'EXPECT ERR the poll already ended'
select end_location_poll(:lunch);
reset role;

\echo '=== PAINTING FREE TIME ON THE GRID'
set role authenticated;
set request.jwt.claim.sub = :e;
select create_plan('Brunch', p_invite_friend_ids => array[:f]::uuid[]) as brunch \gset
set request.jwt.claim.sub = :f;
select paint_availability(:brunch, current_date + 2, '10:00', '12:00', true);
select paint_availability(:brunch, current_date + 2, '12:00', '13:00', true);
select paint_availability(:brunch, current_date + 2, '15:30', '17:00', true);
\echo '--- touching ranges merge'
select start_time, end_time from plan_availability where plan_id = :brunch order by 1;
\echo '--- clearing the middle splits a mark'
select paint_availability(:brunch, current_date + 2, '11:00', '12:00', false);
select start_time, end_time from plan_availability where plan_id = :brunch order by 1;
\echo '--- all day covers the rest'
select paint_availability(:brunch, current_date + 2, '00:00', '24:00', true);
select start_time, end_time from plan_availability where plan_id = :brunch order by 1;
select paint_availability(:brunch, current_date + 2, '00:00', '24:00', false);
select count(*) as cleared from plan_availability where plan_id = :brunch;
\echo 'EXPECT ERR not in the past'
select paint_availability(:brunch, current_date - 1, '10:00', '12:00', true);
\echo 'EXPECT ERR end after start'
select paint_availability(:brunch, current_date + 2, '12:00', '10:00', true);
set request.jwt.claim.sub = :e;
select count(*) as eli_heard_once from notifications where type = 'availability_marked' and plan_id = :brunch;
reset role;

\echo '=== INVITATIONS TO SQUADLE'
select plan_id as anas_plan from plans where host_id = :a order by plan_id limit 1 \gset
set role authenticated;
set request.jwt.claim.sub = :e;
select create_invitation('050-777-0001', :picnic) as tok \gset
select create_invitation('0507770001') = :'tok' as same_link;
select phone, used_by is null as unused, (select count(*) from invitation_plans) as plans from invitations;
\echo 'EXPECT ERR already on Squadle'
select create_invitation('0506000002');
\echo 'EXPECT ERR only the host attaches a plan'
select create_invitation('0507770002', :anas_plan);
\echo 'EXPECT ERR invitations are written only by functions'
insert into invitations (inviter_id, phone) values (:e, '0507770003');
set request.jwt.claim.sub = :f;
select count(*) as fay_sees_elis_invitations from invitations;
reset role;
set role anon;
select first_name, plan_titles from invitation_preview(:'tok');
select count(*) as bad_token from invitation_preview('nope');
reset role;
\echo '--- someone else''s number through the link: an ordinary sign-up'
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a4', 'x1@x.com',
  json_build_object('first_name','X','last_name','Y','phone','0507779999','invite',:'tok')::jsonb);
select count(*) as unrelated_requests from friendships where addressee_id = '00000000-0000-0000-0000-0000000000a4';
\echo '--- the invited number: friend request from Eli, picnic invite waiting on it'
\set n '''00000000-0000-0000-0000-0000000000a5'''
insert into auth.users (id, email, raw_user_meta_data) values
 (:n, 'new@x.com', json_build_object('first_name','Noa','last_name','N','phone','+972 50 777 0001','invite',:'tok')::jsonb);
select f.status, (select count(*) from pending_plan_invites w where w.friendship_id = f.friendship_id) as waiting
  from friendships f where f.addressee_id = :n and f.requester_id = :e;
select used_by = :n as used from invitations where token = :'tok';
set role anon;
select count(*) as link_used_up from invitation_preview(:'tok');
reset role;
set role authenticated;
set request.jwt.claim.sub = :n;
update friendships set status = 'accepted' where addressee_id = :n;
select status from plan_participants where plan_id = :picnic and user_id = :n;
reset role;
\echo '--- a person joins through at most one invitation link'
insert into invitations (inviter_id, phone) values (:e, '0507770009');
\echo 'EXPECT ERR the same person can''t be recorded as joining through a second link'
update invitations set used_by = :n, used_at = now() where phone = '0507770009';
\echo '--- unused invitations stay unlimited'
insert into invitations (inviter_id, phone) values (:e, '0507770010'), (:e, '0507770011');
do $$ begin
  if (select count(*) from invitations where used_by is null and phone in ('0507770010', '0507770011')) <> 2 then
    raise exception 'unused invitations (used_by null) must not clash with each other';
  end if;
end $$;

\echo '=== FIXES: the album opens when the plan starts'
set role authenticated;
set request.jwt.claim.sub = :e;
\echo '--- a plan that already started today: the album is open'
select create_plan('Breakfast today', (now() at time zone 'Asia/Jerusalem')::date, '00:00') as breakfast \gset
insert into plan_notes (plan_id, author_id, body) values (:breakfast, :e, 'Pancakes!');
\echo '--- a plan later today: closed until it starts (needs Israel time before 23:59)'
select create_plan('Late show', (now() at time zone 'Asia/Jerusalem')::date, '23:59') as late \gset
\echo 'EXPECT ERR the album opens when the plan starts, not at midnight'
insert into plan_notes (plan_id, author_id, body) values (:late, :e, 'Too early');
\echo '--- start times are read as Israel time'
reset role;
do $$ begin
  if private.plan_starts_at('2026-07-01', '20:00') <> timestamptz '2026-07-01 20:00+03' then
    raise exception 'plan_starts_at should read the date and time as Israel time (summer)';
  end if;
  if private.plan_starts_at('2026-12-01', null) <> timestamptz '2026-12-01 00:00+02' then
    raise exception 'a plan with no time starts at the beginning of its day, Israel time (winter)';
  end if;
end $$;

\echo '=== FIXES: a cancelled plan shows to the people who were invited'
set role authenticated;
set request.jwt.claim.sub = :e;
select create_plan('Bowling night', p_invite_friend_ids => array[:f]::uuid[]) as bowling \gset
update plans set status = 'cancelled' where plan_id = :bowling;
set request.jwt.claim.sub = :f;
do $$ begin
  if (select count(*) from plans where title = 'Bowling night' and status = 'cancelled') <> 1 then
    raise exception 'an invitee who never answered should still see the cancelled plan';
  end if;
  if not exists (select 1 from notifications n join plans p using (plan_id)
                 where p.title = 'Bowling night' and n.type = 'plan_cancelled') then
    raise exception 'the invitee should hear about the cancellation, with the plan readable';
  end if;
end $$;
\echo 'EXPECT ERR no answering an invite to a cancelled plan'
update plan_participants set status = 'confirmed' where plan_id = :bowling and user_id = :f;

\echo '=== FIXES: when the host sets the place, everyone hears which place'
set request.jwt.claim.sub = :e;
select create_plan('Brunch', p_invite_friend_ids => array[:f]::uuid[]) as brunch \gset
update plans set location = 'Cafe Nona' where plan_id = :brunch;
update plans set plan_date = (now() at time zone 'Asia/Jerusalem')::date + 2 where plan_id = :brunch;
reset role;
do $$
declare v_plan bigint := (select max(plan_id) from plans where title = 'Brunch');
        v_eli uuid := '00000000-0000-0000-0000-0000000000e1';
        v_fay uuid := '00000000-0000-0000-0000-0000000000f1';
begin
  if (select count(*) from notifications where plan_id = v_plan and recipient_id = v_fay
        and type = 'location_decided' and actor_id = v_eli) <> 1 then
    raise exception 'the invitee should hear once that the host picked the place';
  end if;
  if (select count(*) from notifications where plan_id = v_plan and recipient_id = v_fay and type = 'plan_updated') <> 1 then
    raise exception 'only the new date should be a general "plan updated"';
  end if;
  if exists (select 1 from notifications where plan_id = v_plan and recipient_id = v_eli) then
    raise exception 'the host isn''t told about their own change';
  end if;
end $$;

\echo '=== TOUR: each person saves their own tour progress, and only they can read it'
set role authenticated;
set request.jwt.claim.sub = :a;
update users set main_tour_completed_at = now() where user_id = :a;
do $$ begin
  if (select main_tour_completed_at from my_profile()) is null then
    raise exception 'Ana should see that she finished the tour';
  end if;
  if (select plan_tour_completed_at from my_profile()) is not null then
    raise exception 'the plan tour is still open for Ana';
  end if;
end $$;
\echo '--- someone else''s progress'
update users set main_tour_completed_at = now() where user_id = :b;
reset role;
do $$ begin
  if (select main_tour_completed_at from users where user_id = '00000000-0000-0000-0000-0000000000b1') is not null then
    raise exception 'Ana must not be able to mark Ben''s tour as done';
  end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = :b;
\echo 'EXPECT ERR others can''t read tour progress'
select main_tour_completed_at from users where user_id = :a;
\echo '=== TOUR OFFER: the "Take the tour" card is counted on my own row, at most twice'
set role authenticated;
set request.jwt.claim.sub = :a;
do $$ begin
  if (select tour_offer_count from my_profile()) <> 0 or (select tour_offer_seen_at from my_profile()) is not null then
    raise exception 'nobody has seen the card yet';
  end if;
end $$;
update users set tour_offer_count = 1, tour_offer_seen_at = now() where user_id = :a;
do $$ begin
  if (select tour_offer_count from my_profile()) <> 1 or (select tour_offer_seen_at from my_profile()) is null then
    raise exception 'Ana should see that the card was shown once';
  end if;
end $$;
\echo 'EXPECT ERR the card is shown at most twice'
update users set tour_offer_count = 3 where user_id = :a;
\echo '--- someone else''s card'
update users set tour_offer_count = 2 where user_id = :b;
reset role;
do $$ begin
  if (select tour_offer_count from users where user_id = '00000000-0000-0000-0000-0000000000b1') <> 0 then
    raise exception 'Ana must not be able to change Ben''s card';
  end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = :b;
\echo 'EXPECT ERR others can''t read whether the card was shown'
select tour_offer_count from users where user_id = :a;
\echo '--- nothing else opens up'
reset role;
