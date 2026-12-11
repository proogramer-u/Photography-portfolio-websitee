import { useEffect, useRef, useState } from 'react'
import { listDriveDrafts, listDrivePhotos, loadDrivePhoto, publishDriveDraft } from '../../lib/driveGalleryApi'
import AdminProgress from './AdminProgress'

function DrivePhotoPreview({ folder, photo }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl
    loadDrivePhoto(folder, photo.id, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setUrl(objectUrl)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load this preview.')
    })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [folder, photo.id])

  if (error) return <p role="alert">{error}</p>
  if (!url) return <p role="status">Loading preview…</p>
  return <img className="mx-auto max-h-80 w-full object-contain" src={url} alt={photo.name} />
}

function DriveDraftReview({ draft, onBack, onSavingChange, onPublished }) {
  const [photos, setPhotos] = useState(null)
  const [coverId, setCoverId] = useState('')
  const [previewId, setPreviewId] = useState('')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [requiresRefresh, setRequiresRefresh] = useState(false)
  const publishing = useRef(false)
  const folder = draft.folder_id

  useEffect(() => {
    const controller = new AbortController()
    listDrivePhotos(folder, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setPhotos(result.map(photo => ({ ...photo, included: true, caption: '' })))
        setCoverId(result[0]?.id || '')
      }
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message)
    })
    return () => controller.abort()
  }, [folder])

  const selected = photos?.filter(photo => photo.included) || []
  const cover = selected.some(photo => photo.id === coverId) ? coverId : selected[0]?.id
  const preview = photos?.find(photo => photo.id === previewId)
  const tooMany = selected.length > 200
  const canPublish = Boolean(cover) && !tooMany && !progress && !requiresRefresh

  function edit(id, changes) {
    setPhotos(current => current.map(photo => photo.id === id ? { ...photo, ...changes } : photo))
  }

  async function publish(event) {
    event.preventDefault()
    if (publishing.current || !canPublish) return
    publishing.current = true
    onSavingChange(true)
    setProgress('Preparing gallery…')
    setError('')
    try {
      const { id } = await publishDriveDraft(folder, selected, cover, setProgress)
      await onPublished(id)
    } catch (error) {
      setError(error.message)
      setRequiresRefresh(Boolean(error.requiresRefresh))
    } finally {
      publishing.current = false
      setProgress('')
      onSavingChange(false)
    }
  }

  return (
    <form className="admin-simple-form admin-drive-review" onSubmit={publish} aria-busy={Boolean(progress)}>
      <h3 className="text-lg font-bold">{draft.title}</h3>
      <p className="admin-field-hint">Choose the photographs and cover you want to publish. Your originals stay in Drive.</p>
      {error && <p className="admin-feedback admin-feedback-error" role="alert">{error}</p>}
      {!photos && !error && <p role="status">Loading photographs…</p>}
      {photos?.length === 0 && <p>No downloadable JPEG or PNG photographs up to 20 MiB were found in this folder.</p>}
      {preview && <DrivePhotoPreview key={preview.id} folder={folder} photo={preview} />}
      {photos?.length > 0 && (
        <fieldset className="admin-form-fields" disabled={Boolean(progress)}>
          <label>Cover photograph
            <select value={cover || ''} onChange={event => setCoverId(event.target.value)} disabled={!selected.length}>
              {!selected.length && <option value="">No photographs selected</option>}
              {selected.map(photo => <option key={photo.id} value={photo.id}>{photo.name}</option>)}
            </select>
          </label>
          <ul className="space-y-3">
            {photos.map(photo => (
              <li key={photo.id} className="space-y-2 border border-gray-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="break-all">
                    <input className="mr-2" type="checkbox" checked={photo.included} onChange={event => edit(photo.id, { included: event.target.checked })} />
                    {photo.name}
                  </label>
                  <button type="button" className="admin-button-secondary" aria-pressed={previewId === photo.id} aria-label={`Preview ${photo.name}`}
                    onClick={() => setPreviewId(previewId === photo.id ? '' : photo.id)}>Preview</button>
                </div>
                {photo.included && <label>Caption<input maxLength={1000} value={photo.caption} onChange={event => edit(photo.id, { caption: event.target.value })} /></label>}
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {tooMany && <p role="status">Select up to 200 photographs to publish this gallery.</p>}
      {progress && <AdminProgress message={progress} />}
      <div className="admin-form-actions">
        <button type="button" className="admin-button-secondary" onClick={onBack} disabled={Boolean(progress)}>Back to Drive drafts</button>
        <button className="admin-button-primary" disabled={!canPublish}>Upload &amp; Publish</button>
      </div>
    </form>
  )
}

function DriveDraftList({ onSelect }) {
  const [drafts, setDrafts] = useState(null)
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const scan = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    listDriveDrafts(false, controller.signal).then(result => {
      if (!controller.signal.aborted) setDrafts(result)
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message)
    })
    return () => {
      controller.abort()
      scan.current?.abort()
    }
  }, [])

  async function scanNow() {
    if (scan.current) return
    const controller = new AbortController()
    scan.current = controller
    setScanning(true)
    setError('')
    try {
      const result = await listDriveDrafts(true, controller.signal)
      if (!controller.signal.aborted) setDrafts(result)
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      scan.current = null
      if (!controller.signal.aborted) setScanning(false)
    }
  }

  return (
    <div className="admin-simple-form" aria-busy={scanning || (!drafts && !error)}>
      <p className="admin-field-hint">Only folders directly in the Drive inbox with names starting with / become drafts.</p>
      <button type="button" className="admin-button-secondary" onClick={scanNow} disabled={scanning || (!drafts && !error)}>{scanning ? 'Scanning…' : 'Scan now'}</button>
      {error && <p className="admin-feedback admin-feedback-error" role="alert">{error}</p>}
      {!drafts && !error && !scanning && <p role="status">Loading Drive drafts…</p>}
      {scanning && <AdminProgress message="Checking the Drive inbox…" />}
      {drafts?.length === 0 && !scanning && <p role="status">No Drive drafts to review.</p>}
      {drafts?.length > 0 && <ul className="space-y-2">{drafts.map(draft => (
        <li key={draft.folder_id}>
          <button type="button" className="admin-button-secondary" onClick={() => onSelect(draft)} disabled={scanning}>
            Review {draft.title}
          </button>
        </li>
      ))}</ul>}
    </div>
  )
}

export default function AdminDriveDrafts({ onSavingChange, onPublished }) {
  const [draft, setDraft] = useState(null)
  return draft
    ? <DriveDraftReview draft={draft} onBack={() => setDraft(null)} onSavingChange={onSavingChange} onPublished={onPublished} />
    : <DriveDraftList onSelect={setDraft} />
}
