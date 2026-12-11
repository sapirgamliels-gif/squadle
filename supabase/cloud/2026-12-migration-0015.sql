-- Squadle: migration 0015 for the cloud project, in one transaction.
-- Paste into Supabase → SQL Editor and run once.
begin;

-- ==== 20261212000015_invitation_used_once.sql
-- =====================================================================
-- Squadle — each person joins through at most one invitation link
--   (docs/ERD.md, relationship R29 "redeems": USER (0,1) – INVITATION (0,1)).
--   The sign-up flow already uses at most one (private.accept_invitation runs
--   once, when the account is created); now the database enforces it too.
--   A unique constraint allows any number of unused invitations (used_by null).
-- =====================================================================

-- The unique constraint comes with its own index, so the plain one isn't needed
drop index public.invitations_used_by_idx;
alter table public.invitations
  add constraint invitations_used_by_key unique (used_by);

comment on column public.invitations.used_by is
  'Who joined through this link (null: not used yet). Unique: a person joins through at most one invitation.';

insert into supabase_migrations.schema_migrations (version, name) values ('20261212000015', 'invitation_used_once') on conflict do nothing;

commit;
