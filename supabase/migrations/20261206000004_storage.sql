-- =====================================================================
-- Squadle — file storage (Supabase Storage)
--   avatars      public  · {user_id}/...  each user writes only their own folder
--   plan-photos  private · {plan_id}/{user_id}/...  the plan's album: confirmed
--                participants see it; they add photos (into their own folder)
--                once the album opens
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 10 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic']),
       ('plan-photos', 'plan-photos', false, 15 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
on conflict (id) do nothing;

-- The first folder of a plan photo's path, as a plan id (null when it isn't a number)
create or replace function private.photo_plan_id(p_name text)
returns bigint language sql immutable as $$
  select case when (storage.foldername(p_name))[1] ~ '^\d{1,18}$'
              then (storage.foldername(p_name))[1]::bigint end;
$$;
grant execute on function private.photo_plan_id(text) to authenticated;

-- --------------------------------------------------------------- avatars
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

-- ----------------------------------------------------------- plan-photos
create policy plan_photos_read on storage.objects
  for select to authenticated
  using (bucket_id = 'plan-photos' and private.is_confirmed(private.photo_plan_id(name)));
create policy plan_photos_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'plan-photos'
              and (storage.foldername(name))[2] = auth.uid()::text
              and private.is_confirmed(private.photo_plan_id(name))
              and private.album_is_open(private.photo_plan_id(name)));
-- Removing a photo file: the person who added it, or the host
create policy plan_photos_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'plan-photos'
         and ((storage.foldername(name))[2] = auth.uid()::text
              or private.is_plan_host(private.photo_plan_id(name))));
