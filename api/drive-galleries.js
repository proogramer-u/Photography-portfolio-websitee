import { createClient } from '@supabase/supabase-js'
import { createDriveGalleryHandler, DriveGalleryError } from '../server/driveGallery.js'
import { createGoogleDrive } from '../server/googleDrive.js'

let handle

function createHandler() {
  const {
    VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DRIVE_IMPORT_ADMIN_ID,
    DRIVE_INBOX_FOLDER_ID, DRIVE_SERVICE_ACCOUNT_EMAIL, DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY, CRON_SECRET,
  } = process.env
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
  if (!VITE_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !uuid.test(DRIVE_IMPORT_ADMIN_ID) ||
      !/^[\w-]{1,200}$/.test(DRIVE_INBOX_FOLDER_ID || '') || !DRIVE_SERVICE_ACCOUNT_EMAIL ||
      !DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY || !CRON_SECRET) return null

  const db = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const drive = createGoogleDrive({
    rootId: DRIVE_INBOX_FOLDER_ID,
    email: DRIVE_SERVICE_ACCOUNT_EMAIL,
    privateKey: DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY,
  })

  async function getDraft(folder) {
    const { data, error } = await db.from('drive_gallery_drafts')
      .select('gallery_id, published_at, available').eq('folder_id', folder).maybeSingle()
    if (error) throw error
    if (!data || (!data.available && !data.published_at)) throw new DriveGalleryError(404, 'This Drive draft is no longer available.')
    return data
  }

  async function requireDraft(folder) {
    if ((await getDraft(folder)).published_at) throw new DriveGalleryError(409, 'This Drive draft has already been published.')
  }

  return createDriveGalleryHandler({
    cronSecret: CRON_SECRET,
    async isOwner(token) {
      const { data } = await db.auth.getUser(token)
      return data.user?.id === DRIVE_IMPORT_ADMIN_ID
    },
    listFolders: drive.listFolders,
    async saveDrafts(drafts) {
      const { error } = await db.rpc('sync_drive_gallery_drafts', { folders: drafts })
      if (error) throw error
    },
    async listDrafts() {
      const { data, error } = await db.from('drive_gallery_drafts')
        .select('folder_id,title').eq('available', true).is('published_at', null).order('title')
      if (error) throw error
      return data
    },
    async listPhotos(folder) {
      await requireDraft(folder)
      return drive.listPhotos(folder)
    },
    async openPhoto(folder, file, signal) {
      await requireDraft(folder)
      return drive.openPhoto(folder, file, signal)
    },
    async publish(folder, attempt, photos, cover) {
      const draft = await getDraft(folder)
      if (draft.published_at) {
        if (draft.gallery_id) return { id: draft.gallery_id }
        throw new DriveGalleryError(409, 'This Drive draft was already published and its gallery was deleted.')
      }
      const current = new Set((await drive.listPhotos(folder)).map(photo => photo.id))
      if (photos.some(photo => !current.has(photo.id))) {
        throw new DriveGalleryError(409, 'Some selected photos changed in Drive. Reopen the draft before trying again.')
      }
      const { data, error } = await db.rpc('publish_drive_gallery', {
        folder, attempt, photos, cover, admin_id: DRIVE_IMPORT_ADMIN_ID,
      })
      if (error) throw error
      return { id: data }
    },
  })
}

export default {
  fetch(request) {
    handle ||= createHandler()
    return handle ? handle(request) : Response.json(
      { error: 'Drive importing has not been configured for this deployment.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  },
}
