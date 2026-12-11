import { timingSafeEqual } from 'node:crypto'

const driveId = /^[\w-]{1,200}$/
const attemptId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export function driveDraftsFromFolders(folders) {
  return folders.flatMap(({ id, name }) => {
    if (!name.startsWith('/')) return []
    const title = name.slice(1).trim()
    if (!title || !driveId.test(id)) return []
    return [{ folder_id: id, title: title[0].toUpperCase() + title.slice(1) }]
  })
}

export class DriveGalleryError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: privateHeaders })
}

function sameSecret(token, secret) {
  if (!secret || token.length !== secret.length) return false
  const received = Buffer.from(token)
  const expected = Buffer.from(secret)
  return received.length === expected.length && timingSafeEqual(received, expected)
}

async function readSelection(request) {
  const body = await request.json().catch(() => null)
  if (!body || typeof body.attemptId !== 'string' || !attemptId.test(body.attemptId) || !Array.isArray(body.photos)) return null
  const { photos, coverId } = body
  if (!photos.length || photos.length > 200) return null
  const ids = new Set()
  for (const photo of photos) {
    if (!photo || typeof photo.id !== 'string' || !driveId.test(photo.id) || ids.has(photo.id) ||
      typeof photo.caption !== 'string' || photo.caption.length > 1000) return null
    ids.add(photo.id)
  }
  if (!ids.has(coverId)) return null
  return { id: body.attemptId, photos: photos.map(({ id, caption }) => ({ id, caption: caption.trim() })), coverId }
}

export function createDriveGalleryHandler(services) {
  const { cronSecret, isOwner, listFolders, saveDrafts, listDrafts, listPhotos, openPhoto, publish } = services
  return async function handleDriveGallery(request) {
    const url = new URL(request.url)
    const action = url.searchParams.get('action')
    const token = (request.headers.get('authorization') || '').match(/^Bearer (\S+)$/i)?.[1]
    if (!token) return json({ error: 'Sign in to manage Drive drafts.' }, 401)

    try {
      const cron = request.method === 'GET' && action === null && sameSecret(token, cronSecret)
      if (!cron && !await isOwner(token)) return json({ error: 'Drive drafts are available to the portfolio owner only.' }, 403)
      if (cron || (request.method === 'POST' && action === 'scan')) {
        const drafts = driveDraftsFromFolders(await listFolders())
        await saveDrafts(drafts)
        return json(cron ? { scanned: drafts.length } : { drafts: await listDrafts() })
      }
      if (request.method === 'GET' && action === null) return json({ drafts: await listDrafts() })

      const folder = url.searchParams.get('folder')
      if (!folder || !driveId.test(folder)) return json({ error: 'Choose a Drive draft.' }, 400)
      if (request.method === 'GET' && action === 'photos') return json({ photos: await listPhotos(folder) })
      if (request.method === 'GET' && action === 'photo') {
        const file = url.searchParams.get('file')
        if (!file || !driveId.test(file)) return json({ error: 'Choose a photograph.' }, 400)
        const { stream, mimeType } = await openPhoto(folder, file, request.signal)
        return new Response(stream, { headers: { ...privateHeaders, 'Content-Type': mimeType } })
      }
      if (request.method === 'POST' && action === 'publish') {
        const selection = await readSelection(request)
        if (!selection) return json({ error: 'Choose photographs and a cover before publishing.' }, 400)
        return json(await publish(folder, selection.id, selection.photos, selection.coverId))
      }
      return json({ error: 'Unknown Drive gallery action.' }, 404)
    } catch (error) {
      if (error instanceof DriveGalleryError) return json({ error: error.message }, error.status)
      return json({ error: 'Drive galleries are temporarily unavailable. Please try again.' }, 503)
    }
  }
}
