import { createSign } from 'node:crypto'
import { DriveGalleryError, driveDraftsFromFolders } from './driveGallery.js'

const folderType = 'application/vnd.google-apps.folder'
const tokenUrl = 'https://oauth2.googleapis.com/token'
const driveUrl = 'https://www.googleapis.com/drive/v3/files'
const photoFields = 'id,name,mimeType,size,parents,trashed,capabilities(canDownload)'
const maxPhotoSize = 20 * 1024 * 1024

function isSupportedPhoto(file) {
  return ['image/jpeg', 'image/png'].includes(file.mimeType) &&
    Number(file.size) > 0 && Number(file.size) <= maxPhotoSize && file.capabilities?.canDownload === true
}

export function createGoogleDrive({ rootId, email, privateKey }) {
  let access

  async function getToken() {
    if (access && access.expires > Date.now() + 60_000) return access.token
    const now = Math.floor(Date.now() / 1000)
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
    const unsigned = [
      encode({ alg: 'RS256', typ: 'JWT' }),
      encode({ iss: email, scope: 'https://www.googleapis.com/auth/drive.readonly', aud: tokenUrl, iat: now, exp: now + 3600 }),
    ].join('.')
    const value = privateKey.trim()
    const pem = (value.startsWith('"') ? JSON.parse(value) : value).replace(/\\n/g, '\n')
    const signature = createSign('RSA-SHA256').update(unsigned).sign(pem, 'base64url')
    const response = await fetch(tokenUrl, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error('Drive authentication failed')
    const data = await response.json()
    if (!data.access_token) throw new Error('Missing Drive access token')
    access = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 }
    return access.token
  }

  async function driveRequest(id, params, signal) {
    const url = new URL(id ? `${driveUrl}/${encodeURIComponent(id)}` : driveUrl)
    url.search = new URLSearchParams(params).toString()
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${await getToken()}` },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(25_000),
    })
    if (response.status === 404) throw new DriveGalleryError(404, 'This Drive folder or photograph is no longer available.')
    if (!response.ok) throw new Error('Drive request failed')
    return response
  }

  async function listChildren(parent, filter, fields) {
    const files = []
    let pageToken
    do {
      const response = await driveRequest(null, {
        q: `'${parent}' in parents and trashed = false${filter}`,
        fields: `nextPageToken,files(${fields})`,
        pageSize: '100',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        ...(pageToken && { pageToken }),
      })
      const page = await response.json()
      files.push(...(page.files || []))
      pageToken = page.nextPageToken
    } while (pageToken)
    return files
  }

  async function requireInboxFolder(folderId) {
    const response = await driveRequest(folderId, { fields: 'id,name,mimeType,parents,trashed', supportsAllDrives: 'true' })
    const folder = await response.json()
    if (folder.trashed || folder.mimeType !== folderType || !folder.parents?.includes(rootId) || !driveDraftsFromFolders([folder]).length) {
      throw new DriveGalleryError(404, 'This folder is no longer a marked folder in your Drive inbox.')
    }
  }

  return {
    async listFolders() {
      await driveRequest(rootId, { fields: 'id', supportsAllDrives: 'true' })
      return listChildren(rootId, ` and mimeType = '${folderType}'`, 'id,name')
    },
    async listPhotos(folderId) {
      await requireInboxFolder(folderId)
      const files = await listChildren(folderId, " and (mimeType = 'image/jpeg' or mimeType = 'image/png')", photoFields)
      return files.filter(isSupportedPhoto)
        .map(({ id, name }) => ({ id, name }))
        .sort((first, second) => first.name.localeCompare(second.name, undefined, { numeric: true }) || first.id.localeCompare(second.id))
    },
    async openPhoto(folderId, fileId, signal) {
      await requireInboxFolder(folderId)
      const response = await driveRequest(fileId, { fields: photoFields, supportsAllDrives: 'true' }, signal)
      const file = await response.json()
      if (file.trashed || !file.parents?.includes(folderId) || !isSupportedPhoto(file)) {
        throw new DriveGalleryError(404, 'This photograph cannot be imported from this folder.')
      }
      const media = await driveRequest(fileId, { alt: 'media', supportsAllDrives: 'true' }, signal)
      return { stream: media.body, mimeType: file.mimeType }
    },
  }
}
