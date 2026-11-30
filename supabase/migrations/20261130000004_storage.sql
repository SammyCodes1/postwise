-- Private storage buckets. Objects live under "<user_id>/..." and only the
-- owner can read/write them.
insert into storage.buckets (id, name, public)
values ('sources', 'sources', false), ('media', 'media', false)
on conflict (id) do nothing;

create policy "postwise own objects read" on storage.objects for select to authenticated
  using (bucket_id in ('sources', 'media') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "postwise own objects insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('sources', 'media') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "postwise own objects update" on storage.objects for update to authenticated
  using (bucket_id in ('sources', 'media') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "postwise own objects delete" on storage.objects for delete to authenticated
  using (bucket_id in ('sources', 'media') and (storage.foldername(name))[1] = auth.uid()::text);
