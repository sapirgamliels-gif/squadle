-- Local demo only: what the mock server needs on top of supabase/tests/00_supabase_stub.sql
alter table auth.users add column if not exists encrypted_password text;
alter table auth.users add column if not exists created_at timestamptz not null default now();
alter table storage.objects add column if not exists mimetype text;
alter table storage.objects add column if not exists created_at timestamptz not null default now();
create unique index if not exists objects_bucket_name on storage.objects (bucket_id, name);
grant usage on schema auth to service_role;
