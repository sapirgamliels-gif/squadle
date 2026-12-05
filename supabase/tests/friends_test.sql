-- Stage 2 tests: friend requests, search and invite preview. Run after rules_test.sql.
-- Every line marked EXPECT ERR should fail.
\set ON_ERROR_STOP 0
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1','tal@x.com','{"first_name":"Tal","last_name":"Mizrahi"}'),
 ('00000000-0000-0000-0000-0000000000d2','omer@x.com','{"first_name":"Omer","last_name":"Tal"}');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
\echo '--- search by name (email hidden) and by exact email (shown)'
select first_name, last_name, email, relation from search_users('tal');
select first_name, email, relation from search_users('OMER@x.com');
\echo '--- too short / wildcard injection returns nothing'
select count(*) from search_users('a');
select count(*) from search_users('%%');
\echo '--- send, resend'
select send_friend_request('00000000-0000-0000-0000-0000000000d2');
select send_friend_request('00000000-0000-0000-0000-0000000000d2');
\echo 'EXPECT ERR add yourself'
select send_friend_request('00000000-0000-0000-0000-0000000000d1');
\echo '--- Omer sees it as received, declines; Tal still sees sent'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d2';
select relation from search_users('tal mizrahi');
update friendships set status = 'rejected' where addressee_id = auth.uid();
select relation from search_users('tal mizrahi');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select relation from search_users('omer');
select send_friend_request('00000000-0000-0000-0000-0000000000d2') as tal_resends;
\echo '--- Omer changes his mind and adds Tal: fresh request from Omer'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d2';
select send_friend_request('00000000-0000-0000-0000-0000000000d1');
\echo '--- Tal adds Omer back: auto-accept'
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
select send_friend_request('00000000-0000-0000-0000-0000000000d2');
select status, responded_at is not null as responded from friendships where '00000000-0000-0000-0000-0000000000d1' in (requester_id, addressee_id);
\echo 'EXPECT ERR private helpers are not callable from the API role'
select public.are_friends('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
\echo '--- guests see only first name + photo through invite_preview, and cannot search'
reset role; set role anon;
select * from invite_preview('00000000-0000-0000-0000-0000000000d1');
\echo 'EXPECT ERR anon search'
select * from search_users('tal');
\echo 'EXPECT ERR anon reads private helper'
select private.are_friends('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
reset role;
