// Both cover editors must compare the same snapshot, including a missing cover.
export function matchGalleryCover(query, gallery) {
  query = query.eq('id', gallery.id)
  query = gallery.coverPath ? query.eq('cover_path', gallery.coverPath) : query.is('cover_path', null)
  if (gallery.coverPositionSupported) {
    query = query.eq('cover_position_x', gallery.coverPosition?.x ?? 50)
      .eq('cover_position_y', gallery.coverPosition?.y ?? 50)
  }
  return gallery.galleryTrashSupported ? query.is('deleted_at', null) : query
}
