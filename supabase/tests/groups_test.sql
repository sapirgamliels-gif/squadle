-- Stage 3 tests: groups, join links, roles, leaving. Run after phone_search_test.sql.
-- Every line marked EXPECT ERR should fail.
\set ON_ERROR_STOP 0
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1','noa.g@x.com','{"first_name":"Noa","last_name":"Levi"}'),
 ('00000000-0000-0000-0000-0000000000f2','dan.g@x.com','{"first_name":"Dan","last_name":"Cohen"}'),
 ('00000000-0000-0000-0000-0000000000f3','lior.g@x.com','{"first_name":"Lior","last_name":"Ben"}');
-- Noa and Dan are friends; Lior isn't a friend of either
insert into friendships (requester_id, addressee_id, status) values
 ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f2','accepted');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
\echo '--- F7: Noa creates a group and becomes its admin'
select create_group('  Beer crew ', 'Thursdays') is not null as created;
\echo 'EXPECT ERR group with no name'
select create_group('   ');
select g.name, m.role from friend_groups g join group_members m using (group_id) where m.user_id = auth.uid();
\echo 'EXPECT ERR create a group in someone else''s name'
insert into friend_groups (name, created_by) values ('Fake', '00000000-0000-0000-0000-0000000000f2');
\echo 'EXPECT ERR set the invite token yourself'
insert into friend_groups (name, created_by, invite_token) values ('Mine', auth.uid(), gen_random_uuid());
\echo 'EXPECT ERR read the invite token directly'
select invite_token from friend_groups;

\echo '--- F8: Noa adds her friend Dan'
insert into group_members (group_id, user_id)
  select group_id, '00000000-0000-0000-0000-0000000000f2' from friend_groups where name = 'Beer crew';
\echo 'EXPECT ERR add Lior, who isn''t her friend'
insert into group_members (group_id, user_id)
  select group_id, '00000000-0000-0000-0000-0000000000f3' from friend_groups where name = 'Beer crew';

\echo '--- F8: join link. Dan (member, not admin) can''t get it'
select group_invite_token(group_id) is not null as admin_gets_token from friend_groups where name = 'Beer crew';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f2';
\echo 'EXPECT ERR member reads the join link'
select group_invite_token(group_id) from friend_groups where name = 'Beer crew';
\echo 'EXPECT 0 rows: member edits the group'
update friend_groups set name = 'Hacked' where name = 'Beer crew' returning name;
select count(*) as dan_edit_rows from (select 1 from friend_groups where name = 'Hacked') x;

\echo '--- Lior sees nothing of the group'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f3';
select count(*) as lior_sees_groups from friend_groups;
select count(*) as lior_sees_members from group_members;

\echo '--- Lior opens the link: preview, then joins (twice is fine)'
reset role;
select invite_token as tok from friend_groups where name = 'Beer crew' \gset
set role anon;
select name, member_count, is_member from group_invite_preview(:'tok');
\echo 'EXPECT ERR guest joins without logging in'
select join_group(:'tok');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f3';
select join_group(:'tok') is not null as joined;
select join_group(:'tok') is not null as joined_again;
select name, member_count, is_member from group_invite_preview(:'tok');
select count(*) as lior_sees_members from group_members;

\echo '--- Admin resets the link: old one stops working'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
select reset_group_invite(group_id) <> :'tok' as new_token from friend_groups where name = 'Beer crew';
select count(*) as old_link_preview from group_invite_preview(:'tok');
\echo 'EXPECT ERR join with the old link'
select join_group(:'tok');

\echo '--- Roles: last admin can''t leave; after making Dan admin she can'
\echo 'EXPECT ERR last admin leaves'
delete from group_members where user_id = auth.uid();
\echo 'EXPECT ERR admin moves a member to another group'
update group_members set group_id = 999 where user_id = '00000000-0000-0000-0000-0000000000f2';
update group_members set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000f2' returning role;
delete from group_members where user_id = auth.uid() returning user_id;
select count(*) as noa_sees_groups from friend_groups;

\echo '--- F10: Dan (now admin) removes Lior; Lior can''t remove Dan'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f3';
delete from group_members where user_id = '00000000-0000-0000-0000-0000000000f2' returning user_id;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f2';
delete from group_members where user_id = '00000000-0000-0000-0000-0000000000f3' returning user_id;
select u.first_name, m.role from group_members m join users u using (user_id);

\echo '--- Last member leaves: the group is deleted'
delete from group_members where user_id = auth.uid();
reset role;
select count(*) as beer_crew_left from friend_groups where name = 'Beer crew';

\echo '--- An admin deletes a whole group (members go with it)'
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
select create_group('Pizza') as pizza \gset
insert into group_members (group_id, user_id) values (:pizza, '00000000-0000-0000-0000-0000000000f2');
delete from friend_groups where group_id = :pizza returning name;
reset role;
select count(*) as pizza_members_left from group_members where group_id = :pizza;
