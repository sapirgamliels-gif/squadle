-- בדיקת הכללים וה-RLS: כל שורה שמסומנת EXPECT ERR אמורה להיכשל.
-- הרצה: ראו README, סעיף "בדיקות".
\set ON_ERROR_STOP 0
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','Dana@x.com','{"first_name":"דנה","last_name":"כהן"}'),
 ('00000000-0000-0000-0000-00000000000b','yoav@x.com','{"full_name":"Yoav Levi Bar","picture":"http://p"}'),
 ('00000000-0000-0000-0000-00000000000c','noa@x.com','{}');
select user_id, first_name, last_name, email, avatar_url from users order by email;
set role authenticated;
\echo '--- as A'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into friendships (requester_id, addressee_id) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
\echo 'EXPECT ERR self friend'
insert into friendships (requester_id, addressee_id) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a');
\echo 'EXPECT ERR A accepts own request'
update friendships set status='accepted';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
\echo 'EXPECT ERR reverse duplicate'
insert into friendships (requester_id, addressee_id) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a');
update friendships set status='accepted' returning status, responded_at is not null as responded;
\echo '--- C sees no friendships'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select count(*) as c_sees from friendships;
\echo '--- A creates group'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into friend_groups (name, created_by) values ('ערב בירה','00000000-0000-0000-0000-00000000000a') returning group_id;
select * from group_members;
insert into group_members (group_id,user_id) values (1,'00000000-0000-0000-0000-00000000000b');
\echo 'EXPECT ERR add non-friend C'
insert into group_members (group_id,user_id) values (1,'00000000-0000-0000-0000-00000000000c');
\echo 'EXPECT ERR last admin leaves'
delete from group_members where user_id='00000000-0000-0000-0000-00000000000a';
\echo '--- C cannot see group'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select count(*) from friend_groups;
\echo '--- B opens coordination and marks'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into coordinations (group_id, created_by, title, range_start, range_end) values (1,'00000000-0000-0000-0000-00000000000b','ערב', current_date+1, current_date+7);
\echo 'EXPECT ERR range > 31 days'
insert into coordinations (group_id, created_by, title, range_start, range_end) values (1,'00000000-0000-0000-0000-00000000000b','x', current_date+1, current_date+40);
\echo 'EXPECT ERR past start'
insert into coordinations (group_id, created_by, title, range_start, range_end) values (1,'00000000-0000-0000-0000-00000000000b','x', current_date-2, current_date+1);
insert into availabilities values (1,'00000000-0000-0000-0000-00000000000b', current_date+2, 'evening');
\echo 'EXPECT ERR out of range'
insert into availabilities values (1,'00000000-0000-0000-0000-00000000000b', current_date+20, 'evening');
\echo 'EXPECT ERR marking for someone else'
insert into availabilities values (1,'00000000-0000-0000-0000-00000000000a', current_date+2, 'evening');
\echo '--- A slot, B requests'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into open_slots (owner_id, slot_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000a', current_date+1,'10:00','12:00');
\echo 'EXPECT ERR overlap'
insert into open_slots (owner_id, slot_date, start_time, end_time) values ('00000000-0000-0000-0000-00000000000a', current_date+1,'11:00','13:00');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select count(*) as c_sees_slot from open_slots;
\echo 'EXPECT ERR C requests invisible slot'
insert into slot_requests (slot_id, requester_id) values (1,'00000000-0000-0000-0000-00000000000c');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select count(*) as b_sees_slot from open_slots;
insert into slot_requests (slot_id, requester_id, message) values (1,'00000000-0000-0000-0000-00000000000b','קפה?');
\echo 'EXPECT ERR requester approves'
update slot_requests set status='approved';
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
\echo 'EXPECT ERR owner approves directly (needs RPC)'
update slot_requests set status='approved';
update open_slots set status='cancelled' where slot_id=1;
select status from slot_requests;
\echo 'EXPECT ERR direct meeting insert w/o participants (deferred)'
insert into meetings (group_id, created_by, title, meeting_date) values (1,'00000000-0000-0000-0000-00000000000a','x',current_date+3);
begin;
insert into meetings (group_id, created_by, title, meeting_date) values (1,'00000000-0000-0000-0000-00000000000a','ערב',current_date+3);
insert into meeting_participants (meeting_id,user_id) values (currval('meetings_meeting_id_seq'),'00000000-0000-0000-0000-00000000000a'),(currval('meetings_meeting_id_seq'),'00000000-0000-0000-0000-00000000000b');
commit;
select meeting_id, user_id, rsvp from meeting_participants;
\echo 'EXPECT ERR photo before meeting happened'
insert into photos (meeting_id, uploaded_by, file_url) values ((select max(meeting_id) from meetings),'00000000-0000-0000-0000-00000000000a','u');
\echo 'EXPECT ERR edit other user profile (0 rows)'
update users set first_name='hack' where email='yoav@x.com';
update users set phone='050' where user_id=auth.uid() returning first_name, phone;
reset role;
