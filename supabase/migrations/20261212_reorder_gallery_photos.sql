begin;

create function public.reorder_gallery_photos(target_gallery uuid, expected_photo_ids uuid[], new_photo_ids uuid[])
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_ids uuid[];
  current_slots integer[];
  trash_slots integer[];
  new_slots integer[];
  photo_count integer;
  updated_count integer;
  slot bigint;
  next_max bigint := 2147483647;
begin
  -- Serialize reorders and wait for inserts holding the gallery's foreign-key lock.
  perform 1 from public.galleries where id = target_gallery and deleted_at is null for update;
  if not found then return false; end if;

  -- Lock the existing rows so a move to or from Trash cannot change the snapshot mid-save.
  perform 1 from public.photos where gallery_id = target_gallery order by id for update;
  select
    array_agg(id order by sort_order, id) filter (where deleted_at is null),
    array_agg(sort_order order by sort_order, id) filter (where deleted_at is null),
    coalesce(array_agg(distinct sort_order) filter (where deleted_at is not null), '{}'::integer[])
  into current_ids, current_slots, trash_slots
  from public.photos where gallery_id = target_gallery;

  if current_ids is null or current_ids is distinct from expected_photo_ids then return false; end if;
  photo_count := cardinality(current_ids);
  if photo_count < 2 or new_photo_ids is null or
     array(select id from unnest(new_photo_ids) as requested(id) order by id) is distinct from
     array(select id from unnest(current_ids) as existing(id) order by id) then
    raise exception 'Invalid photo sequence' using errcode = '22023';
  end if;

  -- Reuse the existing slots where possible. Resolve legacy ties downward so
  -- an append that already read the old maximum still lands after this sequence.
  new_slots := current_slots;
  for position in reverse photo_count..1 loop
    slot := least(current_slots[position], next_max);
    while slot = any(trash_slots) loop
      slot := slot - 1;
    end loop;
    if slot < -2147483648 then
      raise exception 'No unique photo order slots available' using errcode = '22003';
    end if;
    new_slots[position] := slot::integer;
    next_max := slot - 1;
  end loop;

  update public.photos as photo
    set sort_order = requested.sort_order
    from unnest(new_photo_ids, new_slots) as requested(id, sort_order)
    where photo.id = requested.id and photo.gallery_id = target_gallery and photo.deleted_at is null;
  get diagnostics updated_count = row_count;
  if updated_count <> photo_count then
    raise exception 'Incomplete photo reorder';
  end if;
  return true;
end;
$$;

revoke execute on function public.reorder_gallery_photos(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_gallery_photos(uuid, uuid[], uuid[]) to authenticated;
notify pgrst, 'reload schema';

commit;
