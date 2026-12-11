import { supabase } from './supabase'
import { bucket } from './galleryApi'
import { createCoverVariant, processImage } from './imageProcessing'
import { validateUploadFile } from './uploadValidation'
import { stageDriveGallery } from './driveGalleryPublish'

async function currentSession() {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Sign in again to manage Drive drafts.')
  return data.session
}

async function requestDrive(params, options = {}) {
  const session = await currentSession()
  const query = new URLSearchParams(params)
  const response = await fetch(`/api/drive-galleries${query.size ? `?${query}` : ''}`, {
    ...options,
    headers: { Authorization: `Bearer ${session.access_token}`, ...(options.body && { 'Content-Type': 'application/json' }) },
  })
  const type = response.headers.get('content-type')?.split(';')[0]
  const isJson = type === 'application/json'
  const expectedType = params?.action === 'photo' ? ['image/jpeg', 'image/png'].includes(type) : isJson
  if (!response.ok || !expectedType) {
    const details = isJson ? await response.json().catch(() => null) : null
    const error = new Error(details?.error || 'Drive galleries are temporarily unavailable.')
    error.status = response.status
    throw error
  }
  return isJson ? response.json() : response.blob()
}

export async function listDriveDrafts(scan = false, signal) {
  const result = await requestDrive(scan ? { action: 'scan' } : {}, { method: scan ? 'POST' : 'GET', signal })
  return result.drafts
}

export async function listDrivePhotos(folder, signal) {
  const result = await requestDrive({ action: 'photos', folder }, { signal })
  return result.photos
}

export function loadDrivePhoto(folder, file, signal) {
  return requestDrive({ action: 'photo', folder, file }, { signal })
}

export async function publishDriveDraft(folder, photos, coverId, onProgress) {
  const session = await currentSession()
  const attemptId = crypto.randomUUID()
  const storage = supabase.storage.from(bucket)
  return stageDriveGallery({
    prefix: `drive-imports/${session.user.id}/${attemptId}`, photos, coverId,
  }, {
    async prepare(photo, isCover) {
      const blob = await loadDrivePhoto(folder, photo.id)
      const file = new File([blob], photo.name, { type: blob.type })
      validateUploadFile(file)
      return { image: await processImage(file), cover: isCover ? await createCoverVariant(file) : null }
    },
    async upload(path, image) {
      const { error } = await storage.upload(path, image, { contentType: 'image/webp', upsert: false })
      if (error) throw new Error('Could not upload the selected photographs. The gallery was not published.')
    },
    async remove(paths) {
      const { error } = await storage.remove(paths)
      if (error) throw error
    },
    async commit() {
      try {
        return await requestDrive({ action: 'publish', folder }, {
          method: 'POST',
          body: JSON.stringify({ attemptId, photos: photos.map(({ id, caption }) => ({ id, caption })), coverId }),
        })
      } catch (error) {
        if (error.status === 409) throw error
        const unconfirmed = new Error('Publication could not be confirmed. Return to Drive drafts and refresh before trying again.')
        unconfirmed.requiresRefresh = true
        throw unconfirmed
      }
    },
  }, onProgress)
}
