export async function stageDriveGallery({ prefix, photos, coverId }, { prepare, upload, remove, commit }, onProgress = () => {}) {
  const attempted = []
  async function send(path, image) {
    attempted.push(path)
    await upload(path, image)
  }

  try {
    for (const [index, photo] of photos.entries()) {
      onProgress(`Preparing photograph ${index + 1} of ${photos.length}…`)
      const { image, cover } = await prepare(photo, photo.id === coverId)
      onProgress(`Uploading photograph ${index + 1} of ${photos.length}…`)
      await send(`${prefix}/photos/${photo.id}.webp`, image)
      if (cover) await send(`${prefix}/cover.webp`, cover)
    }
  } catch (error) {
    if (attempted.length) {
      try { await remove(attempted) }
      catch { throw new Error('The upload stopped and some files could not be cleaned up. The gallery was not published.') }
    }
    throw error
  }

  // Once publication starts, a lost response may still mean the transaction committed.
  onProgress('Publishing gallery…')
  return commit()
}
