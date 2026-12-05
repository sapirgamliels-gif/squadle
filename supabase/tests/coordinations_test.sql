-- Stage 4 tests: plans, marking times, closing into a meetup. Run after groups_test.sql.
-- Every line marked EXPECT ERR should fail.
\set ON_ERROR_STOP 0
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','maya.c@x.com','{"first_name":"Maya","last_name":"Paz"}'),
 ('00000000-0000-0000-0000-0000000000a2','yoni.c@x.com','{"first_name":"Yoni","last_name":"Gal"}'),
 ('00000000-0000-0000-0000-0000000000a3','roni.c@x.com','{"first_name":"Roni","last_name":"Or"}'),
 ('00000000-0000-0000-0000-0000000000a4','out.c@x.com','{"first_name":"Out","last_name":"Sider"}');
insert into friendships (requester_id, addressee_id, status) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2','accepted'),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a3','accepted');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select create_group('Plan crew') as g \gset
insert into group_members (group_id, user_id) values
 (:g, '00000000-0000-0000-0000-0000000000a2'), (:g, '00000000-0000-0000-0000-0000000000a3');

\echo '--- F11: Yoni (a member) opens a plan'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
insert into coordinations (group_id, created_by, title, range_start, range_end, respond_by)
  values (:g, auth.uid(), 'Beer night', current_date + 1, current_date + 7, current_date + 3)
  returning coordination_id as c \gset

\echo '--- F12: marks are replaced as a set'
select set_my_availability(:c, jsonb_build_array(
  jsonb_build_object('date', current_date + 2, 'part', 'evening'),
  jsonb_build_object('date', current_date + 3, 'part', 'evening'),
  jsonb_build_object('date', current_date + 3, 'part', 'evening'))) as yoni_saved;
select set_my_availability(:c, jsonb_build_array(
  jsonb_build_object('date', current_date + 2, 'part', 'evening'),
  jsonb_build_object('date', current_date + 4, 'part', 'morning'))) as yoni_saved_again;
select slot_date - current_date as day, day_part from availabilities where user_id = auth.uid() order by 1, 2;
\echo 'EXPECT ERR mark outside the range (and nothing changes)'
select set_my_availability(:c, jsonb_build_array(jsonb_build_object('date', current_date + 20, 'part', 'noon')));
select count(*) as yoni_still_has from availabilities where user_id = auth.uid();
\echo 'EXPECT ERR bad day part'
select set_my_availability(:c, jsonb_build_array(jsonb_build_object('date', current_date + 2, 'part', 'night')));

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select set_my_availability(:c, jsonb_build_array(
  jsonb_build_object('date', current_date + 2, 'part', 'evening'),
  jsonb_build_object('date', current_date + 4, 'part', 'morning')));

\echo '--- F13: the overlap map is a grouped count'
select slot_date - current_date as day, day_part, count(*) as free
from availabilities where coordination_id = :c group by 1, 2 order by free desc, 1, 2;

\echo '--- Outsider sees nothing and can''t mark'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a4';
select count(*) as outsider_sees_plans from coordinations;
select count(*) as outsider_sees_marks from availabilities;
\echo 'EXPECT ERR outsider marks'
select set_my_availability(:c, jsonb_build_array(jsonb_build_object('date', current_date + 2, 'part', 'evening')));

\echo '--- Only organizer/admin pick the time'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
\echo 'EXPECT ERR plain member closes the plan'
select close_coordination(:c, current_date + 2, '20:00', 'Bar');
\echo 'EXPECT 0 rows: member edits the plan'
update coordinations set title = 'Hacked' where coordination_id = :c returning title;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
\echo 'EXPECT ERR organizer closes it directly without a meetup'
update coordinations set status = 'closed' where coordination_id = :c;
\echo 'EXPECT ERR organizer changes the date range'
update coordinations set range_end = current_date + 9 where coordination_id = :c;
\echo 'EXPECT ERR reply-by after the range'
update coordinations set respond_by = current_date + 30 where coordination_id = :c;
\echo 'EXPECT ERR pick a date outside the range'
select close_coordination(:c, current_date + 10);
update coordinations set title = 'Beer night!' where coordination_id = :c returning title;

\echo '--- F15: organizer picks; meetup with all members, plan closed'
select close_coordination(:c, current_date + 2, '20:00', ' Bar Tov ') is not null as meetup_created;
select c.status, m.title, m.meeting_date - current_date as day, m.start_time, m.location, m.group_id = :g as same_group
from coordinations c join meetings m using (meeting_id) where c.coordination_id = :c;
select u.first_name, p.rsvp from meeting_participants p join users u using (user_id)
  join coordinations c on c.meeting_id = p.meeting_id where c.coordination_id = :c order by 1;
\echo 'EXPECT ERR close twice'
select close_coordination(:c, current_date + 2);
\echo 'EXPECT ERR change marks after closing'
select set_my_availability(:c, '[]'::jsonb);
\echo 'EXPECT ERR reopen'
update coordinations set status = 'open' where coordination_id = :c;

\echo '--- An admin can cancel a plan she didn''t open'
insert into coordinations (group_id, created_by, title, range_start, range_end)
  values (:g, auth.uid(), 'Brunch', current_date, current_date + 2) returning coordination_id as c2 \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update coordinations set status = 'cancelled' where coordination_id = :c2 returning status;

\echo '--- Closing needs 2 people: a one-person group can''t create a meetup'
select create_group('Solo') as solo \gset
insert into coordinations (group_id, created_by, title, range_start, range_end)
  values (:solo, auth.uid(), 'Me time', current_date, current_date + 1) returning coordination_id as c3 \gset
\echo 'EXPECT ERR meetup with one person'
select close_coordination(:c3, current_date + 1);
select status as solo_plan_still from coordinations where coordination_id = :c3;
reset role;
