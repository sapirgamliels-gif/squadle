-- Search by phone: every format of the same Israeli number finds the person;
-- partial numbers find no one, and the phone is shown only when searched for.
\set ON_ERROR_STOP 0
insert into auth.users (id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1','maya@x.com','{"first_name":"Maya","last_name":"Golan","phone":"050-123-4567"}'),
 ('00000000-0000-0000-0000-0000000000e2','ron@x.com','{"first_name":"Ron","last_name":"Avraham"}');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e2';
\echo '--- each should find Maya with her phone shown'
select first_name, phone from search_users('0501234567');
select first_name, phone from search_users('+972 50 123 4567');
select first_name, phone from search_users('972501234567');
select first_name, phone from search_users('(050) 123-4567');
\echo '--- partial number: 0 rows'
select count(*) from search_users('0501234');
select count(*) from search_users('4567');
\echo '--- name search hides the phone'
select first_name, phone from search_users('maya');
reset role;
