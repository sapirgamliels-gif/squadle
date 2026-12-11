-- Local demo only: every change to a public table is announced on channel mock_realtime,
set client_min_messages = warning;
-- which the mock server turns into Supabase Realtime "postgres_changes" messages
create schema if not exists mock_rt;
create or replace function mock_rt.notify() returns trigger language plpgsql as $$
begin
  perform pg_notify('mock_realtime', json_build_object(
    'table', TG_TABLE_NAME, 'type', TG_OP,
    'record', case when TG_OP <> 'DELETE' then row_to_json(NEW) end,
    'old_record', case when TG_OP <> 'INSERT' then row_to_json(OLD) end,
    'commit_timestamp', now())::text);
  return null;
end $$;
grant usage on schema mock_rt to authenticated, anon;
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop trigger if exists mock_rt_notify on public.%I', t);
    execute format('create trigger mock_rt_notify after insert or update or delete on public.%I for each row execute function mock_rt.notify()', t);
  end loop;
end $$;
