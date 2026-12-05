-- =====================================================================
-- Squadle — אחסון קבצים (Supabase Storage)
-- avatars: תמונות פרופיל. כל משתמש כותב רק לתיקייה {user_id}/...
-- (באקטים לתמונות קבוצה ומפגשים יתווספו בשלבים 3 ו-7)
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 10 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
on conflict (id) do nothing;

create policy avatars_read on storage.objects
  for select to authenticated using (bucket_id = 'avatars');

create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
