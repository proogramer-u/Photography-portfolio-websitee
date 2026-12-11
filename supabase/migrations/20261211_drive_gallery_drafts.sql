create table public.drive_gallery_drafts (
  folder_id text primary key,
  title text not null,
  available boolean not null default true,
  published_at timestamptz,
  gallery_id uuid references public.galleries(id) on delete set null
);

alter table public.drive_gallery_drafts enable row level security;
revoke all on public.drive_gallery_drafts from public, anon, authenticated;
grant select, insert, update on public.drive_gallery_drafts to service_role;

create function public.sync_drive_gallery_drafts(folders jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(7191151);

  insert into public.drive_gallery_drafts (folder_id, title)
  select incoming.folder_id, incoming.title
  from jsonb_to_recordset(folders) as incoming(folder_id text, title text)
  on conflict (folder_id) do update
    set title = excluded.title, available = true
    where drive_gallery_drafts.published_at is null;

  update public.drive_gallery_drafts as draft
  set available = false
  where draft.published_at is null and draft.available
    and not exists (
      select from jsonb_to_recordset(folders) as incoming(folder_id text)
      where incoming.folder_id = draft.folder_id
    );
end;
$$;

create function public.publish_drive_gallery(folder text, attempt uuid, photos jsonb, cover text, admin_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  draft public.drive_gallery_drafts%rowtype;
  new_gallery uuid;
  gallery_slug text;
  storage_prefix text := 'drive-imports/' || admin_id::text || '/' || attempt::text;
  cover_path text := storage_prefix || '/cover.webp';
begin
  select * into strict draft from public.drive_gallery_drafts where folder_id = folder for update;
  if draft.published_at is not null then
    if draft.gallery_id is null then raise exception 'Drive gallery already published and removed'; end if;
    return draft.gallery_id;
  end if;

  if not draft.available or jsonb_array_length(photos) not between 1 and 200
    or not exists (select from jsonb_array_elements(photos) as item where item->>'id' = cover)
    or not exists (
      select from storage.objects where bucket_id = 'portfolio-images'
        and name = cover_path and owner_id = admin_id::text
    )
    or exists (
      select from jsonb_array_elements(photos) as item where not exists (
        select from storage.objects where bucket_id = 'portfolio-images'
          and name = storage_prefix || '/photos/' || (item->>'id') || '.webp' and owner_id = admin_id::text
      )
    ) then
    raise exception 'Drive gallery uploads are incomplete';
  end if;

  gallery_slug := trim(both '-' from left(regexp_replace(lower(draft.title), '[^a-z0-9]+', '-', 'g'), 120));
  if gallery_slug = '' then gallery_slug := 'gallery'; end if;
  insert into public.galleries (title, slug, status, cover_path)
  values (draft.title, gallery_slug, 'published', cover_path)
  on conflict (slug) do nothing returning id into new_gallery;

  if new_gallery is null then
    insert into public.galleries (title, slug, status, cover_path)
    values (draft.title, gallery_slug || '-' || gen_random_uuid(), 'published', cover_path)
    returning id into new_gallery;
  end if;

  insert into public.photos (gallery_id, storage_path, caption, sort_order)
  select new_gallery, storage_prefix || '/photos/' || (item->>'id') || '.webp',
    nullif(item->>'caption', ''), (position - 1)::integer
  from jsonb_array_elements(photos) with ordinality as items(item, position);

  update public.drive_gallery_drafts set gallery_id = new_gallery, published_at = now()
  where folder_id = folder;
  return new_gallery;
end;
$$;

revoke execute on function public.sync_drive_gallery_drafts(jsonb) from public, anon, authenticated;
revoke execute on function public.publish_drive_gallery(text, uuid, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.sync_drive_gallery_drafts(jsonb) to service_role;
grant execute on function public.publish_drive_gallery(text, uuid, jsonb, text, uuid) to service_role;

-- Existing portfolio upload paths retain their policies.
create policy "Drive import uploads belong to the uploader"
  on storage.objects as restrictive for insert to authenticated
  with check (
    bucket_id <> 'portfolio-images' or split_part(name, '/', 1) <> 'drive-imports'
    or split_part(name, '/', 2) = (select auth.uid())::text
  );

create policy "Only the uploader can update Drive import objects"
  on storage.objects as restrictive for update to authenticated
  using (
    bucket_id <> 'portfolio-images' or split_part(name, '/', 1) <> 'drive-imports'
    or owner_id = (select auth.uid())::text
  )
  with check (
    bucket_id <> 'portfolio-images' or split_part(name, '/', 1) <> 'drive-imports'
    or (split_part(name, '/', 2) = (select auth.uid())::text and owner_id = (select auth.uid())::text)
  );

create policy "Only the uploader can delete Drive import objects"
  on storage.objects as restrictive for delete to authenticated
  using (
    bucket_id <> 'portfolio-images' or split_part(name, '/', 1) <> 'drive-imports'
    or owner_id = (select auth.uid())::text
  );
