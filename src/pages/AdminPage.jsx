import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import PageTransition from '../components/PageTransition'
import AdminGalleryForm from '../components/AdminGalleryForm'
import AdminWorkspace from '../components/admin/AdminWorkspace'
import AdminDialog from '../components/admin/AdminDialog'
import AdminSidebar from '../components/admin/AdminSidebar'
import AdminPhotoPreview from '../components/admin/AdminPhotoPreview'
import AdminPhotoOrder from '../components/admin/AdminPhotoOrder'
import AdminCoverEditor from '../components/admin/AdminCoverEditor'
import AdminPhotoUpload from '../components/admin/AdminPhotoUpload'
import AdminTrash from '../components/admin/AdminTrash'
import AdminDriveDrafts from '../components/admin/AdminDriveDrafts'
import { listAllGalleries } from '../lib/galleryApi'
import { renameGallery, setGalleryStatus, setGalleryCover, moveGalleryToTrash } from '../lib/adminGalleryApi'
import { reorderGalleryPhotos } from '../lib/adminPhotoApi'
import { supabase } from '../lib/supabase'
import './admin.css'

export default function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get('gallery')
  const [galleries, setGalleries] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const [dialogError, setDialogError] = useState('')
  const [dialogRequiresRefresh, setDialogRequiresRefresh] = useState(false)
  const actionPending = useRef(false)
  const latestRead = useRef(null)

  async function loadGalleries() {
    const request = listAllGalleries()
    latestRead.current = request
    try {
      const data = await request
      if (latestRead.current === request) setGalleries(data)
    } catch {
      if (latestRead.current === request) setError('Your galleries are temporarily unavailable. Please try again.')
    } finally {
      if (latestRead.current === request) {
        latestRead.current = null
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    loadGalleries()
    return () => { latestRead.current = null }
  }, [])

  useEffect(() => {
    const closeOnHistory = () => { if (!busy) setDialog(null) }
    window.addEventListener('popstate', closeOnHistory)
    return () => window.removeEventListener('popstate', closeOnHistory)
  }, [busy])

  function refresh() {
    setLoading(true)
    setError('')
    return loadGalleries()
  }

  function closeAndRefresh() {
    setDialog(null)
    return refresh()
  }

  function selectGallery(id) {
    if (busy) return
    setSearchParams(id ? { gallery: id } : {})
    setDialog(null)
    setDialogError('')
    setNotice('')
  }

  function openDialog(next) { if (!busy) { setDialogError(''); setDialogRequiresRefresh(false); setNotice(''); setDialog(next) } }
  function closeDialog() { if (!busy) setDialog(null) }

  async function runAction(action, message, close = false) {
    if (actionPending.current) return
    actionPending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    setDialogError('')
    try {
      await action()
      setNotice(message)
      if (close) setDialog(null)
      await refresh()
    } catch (error) {
      const message = dialog?.type === 'reorder' ? error.message
        : error.requiresRefresh ? 'This change could not be confirmed. Refresh before trying again.'
        : 'Could not save this change. Check your access and try again.'
      setDialogRequiresRefresh(Boolean(error.requiresRefresh))
      if (dialog) setDialogError(message)
      else setError(message)
    } finally { actionPending.current = false; setBusy(false) }
  }

  function handleDelete(gallery) {
    if (!gallery.galleryTrashSupported) { setError('Apply the gallery-Trash migration before deleting galleries.'); return }
    openDialog({ type: 'trashGallery', gallery })
  }

  function confirmGalleryTrash(gallery) {
    runAction(async () => {
      await moveGalleryToTrash(gallery.id)
      if (selectedId === gallery.id) setSearchParams({})
    }, 'Gallery moved to Trash. You can restore it later.', true)
  }

  function handleStatus(gallery) {
    if (gallery.status !== 'published' && (!gallery.images.length || !gallery.cover)) {
      setError('Add photographs and choose a cover before publishing this gallery.')
      return
    }
    runAction(() => setGalleryStatus(gallery.id, gallery.status === 'published' ? 'draft' : 'published'), gallery.status === 'published' ? 'Gallery unpublished.' : 'Gallery published.')
  }

  function savePhotoOrder(gallery, newIds) {
    const expectedIds = gallery.images.map((photo) => photo.id)
    runAction(() => reorderGalleryPhotos(gallery.id, expectedIds, newIds), 'Photo order saved.', true)
  }

  async function signOut() {
    setBusy(true)
    const reportError = () => {
      if (dialog) setDialogError('Could not sign out. Please try again.')
      else setError('Could not sign out. Please try again.')
    }
    try {
      const { error } = await supabase.auth.signOut()
      if (error) reportError()
    } catch { reportError() }
    finally { setBusy(false) }
  }

  const selected = galleries.find((gallery) => gallery.id === selectedId)
  const selectedPhoto = selected?.images.find((photo) => photo.id === dialog?.photoId)
  const onCreate = () => openDialog({ type: 'create' })
  const onRename = (gallery) => { setRenameValue(gallery.title); openDialog({ type: 'rename', gallery }) }
  const onEditCover = (gallery) => openDialog({ type: 'cover', gallery })

  return (
    <PageTransition>
      <AdminWorkspace galleries={galleries} selectedId={selectedId} loading={loading} error={error} notice={notice} busy={busy} onSelect={selectGallery} onCreate={onCreate} onSignOut={signOut} onMenu={() => openDialog({ type: 'navigation' })} onRename={onRename} onEditCover={onEditCover} onStatus={handleStatus} onDelete={handleDelete} onPhoto={(photo) => openDialog({ type: 'photo', photoId: photo.id })} onPhotoDelete={(photo) => openDialog({ type: 'photo', photoId: photo.id, confirmDelete: true })} onReorder={(gallery) => openDialog({ type: 'reorder', gallery })} onTrash={() => openDialog({ type: 'trash' })} onUpload={() => openDialog({ type: 'upload' })} onDriveDrafts={() => openDialog({ type: 'drive' })} onRetry={refresh} />
      <AnimatePresence mode="wait">
      {dialog && (dialog.type !== 'photo' || selectedPhoto) && (dialog.type !== 'upload' || selected) && <AdminDialog key={`${dialog.type}-${dialog.gallery?.id || dialog.photoId || (dialog.type === 'upload' ? selectedId : '')}`} title={{ create: 'Create Gallery', rename: 'Rename Gallery', navigation: 'My Galleries', upload: 'Upload Photos', photo: 'Photograph', cover: 'Edit Gallery Cover', trash: 'Trash', trashGallery: 'Move Gallery to Trash', drive: 'Google Drive Drafts', reorder: 'Reorder Photos' }[dialog.type]} onClose={closeDialog} dismissible={!busy} wide={['photo', 'trash', 'drive'].includes(dialog.type)}>
        {dialogError && <div className="admin-feedback admin-feedback-error" role="alert"><p>{dialogError}</p>{dialogRequiresRefresh && <button className="admin-button-secondary" disabled={busy} onClick={closeAndRefresh}>Refresh galleries</button>}</div>}
        {dialog.type === 'trashGallery' && <div className="admin-simple-form"><p>Move “{dialog.gallery.title}” to Trash? Its photographs, cover, and publication status will be preserved. You can restore it later.</p><div className="admin-form-actions"><button className="admin-button-secondary" disabled={busy} onClick={closeDialog}>Cancel</button><button className="admin-button-danger" disabled={busy || dialogRequiresRefresh} onClick={() => confirmGalleryTrash(dialog.gallery)}>{busy ? 'Moving…' : 'Move Gallery to Trash'}</button></div></div>}
        {dialog.type === 'trash' && <AdminTrash onSavingChange={setBusy} onChanged={refresh} />}
        {dialog.type === 'create' && <AdminGalleryForm onSavingChange={setBusy} onCancel={closeDialog} onRefresh={closeAndRefresh} onSaved={() => { setNotice('Gallery created.'); return closeAndRefresh() }} />}
        {dialog.type === 'drive' && <AdminDriveDrafts onSavingChange={setBusy} onPublished={async (id) => {
          setDialog(null)
          setNotice('Drive gallery published.')
          setSearchParams({ gallery: id })
          await refresh()
        }} />}
        {dialog.type === 'cover' && <AdminCoverEditor gallery={dialog.gallery} onSavingChange={setBusy} onCancel={closeDialog} onRefresh={closeAndRefresh} onSaved={() => { setNotice('Gallery cover updated.'); return closeAndRefresh() }} />}
        {dialog.type === 'rename' && <form className="admin-simple-form" onSubmit={(event) => { event.preventDefault(); runAction(() => renameGallery(dialog.gallery.id, renameValue), 'Gallery renamed. Its URL is unchanged.', true) }}><label>Gallery name<input autoFocus required value={renameValue} onChange={(event) => setRenameValue(event.target.value)} /></label><p>The existing gallery URL will stay the same.</p><button className="admin-button-primary" disabled={busy || !renameValue.trim()}>{busy ? 'Saving…' : 'Save Changes'}</button></form>}
        {dialog.type === 'navigation' && <AdminSidebar galleries={galleries} selectedId={selectedId} onSelect={selectGallery} onCreate={onCreate} onTrash={() => openDialog({ type: 'trash' })} onSignOut={signOut} busy={busy} />}
        {dialog.type === 'upload' && <AdminPhotoUpload gallery={selected} onSavingChange={setBusy} onCancel={closeDialog} onSaved={async (count) => { setDialog(null); setNotice(`${count} photograph${count === 1 ? '' : 's'} added.`); await refresh() }} />}
        {dialog.type === 'reorder' && <AdminPhotoOrder gallery={dialog.gallery} busy={busy} requiresRefresh={dialogRequiresRefresh} onSave={(ids) => savePhotoOrder(dialog.gallery, ids)} onCancel={closeDialog} />}
        {dialog.type === 'photo' && selectedPhoto && <AdminPhotoPreview photo={selectedPhoto} gallery={selected} busy={busy || dialogRequiresRefresh} confirmDelete={dialog.confirmDelete} onSavingChange={setBusy} onRefresh={closeAndRefresh} onSaved={(kind) => { setNotice(kind === 'delete' ? 'Photograph moved to Trash. You can restore it later.' : 'Caption updated.'); return closeAndRefresh() }} onCover={() => runAction(() => setGalleryCover(selected, selectedPhoto.id), 'Gallery cover updated.', true)} />}
      </AdminDialog>}
      </AnimatePresence>
    </PageTransition>
  )
}
