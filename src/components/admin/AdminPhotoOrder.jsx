import { useLayoutEffect, useRef, useState } from 'react'
import { motion as Motion, useReducedMotion } from 'framer-motion'
import usePhotoOrderDrag from './usePhotoOrderDrag'

export default function AdminPhotoOrder({ gallery, busy, requiresRefresh, onSave, onCancel }) {
  const [photos, setPhotos] = useState(gallery.images)
  const [announcement, setAnnouncement] = useState('')
  const strip = useRef(null)
  const focusAfterMove = useRef(null)
  const reduced = useReducedMotion()
  const locked = busy || requiresRefresh
  const changed = photos.some((photo, index) => photo.id !== gallery.images[index].id)
  function movePhoto(from, to) {
    setPhotos((current) => {
      const next = [...current]
      const [photo] = next.splice(from, 1)
      next.splice(to, 0, photo)
      return next
    })
  }

  function announce(photo, to) {
    setAnnouncement(`${photo?.caption || 'Photograph'} moved to position ${to + 1} of ${photos.length}.`)
  }

  const { preview, x } = usePhotoOrderDrag(strip, locked, movePhoto, (id, to) => {
    announce(gallery.images.find((photo) => photo.id === id), to)
  })
  const previewPhoto = preview && photos.find((photo) => photo.id === preview.id)
  const editingDisabled = locked || Boolean(preview)

  useLayoutEffect(() => {
    const control = focusAfterMove.current
    if (control) {
      control.focus({ preventScroll: true })
      const tile = control.closest('li')
      const viewport = strip.current
      const left = viewport.scrollLeft
      const right = left + viewport.clientWidth
      const tileRight = tile.offsetLeft + tile.offsetWidth
      // The tile can still be animating from its old position.
      const target = Math.min(tile.offsetLeft, Math.max(left, tileRight - viewport.clientWidth))
      if (tile.offsetLeft < left || tileRight > right) {
        viewport.scrollTo({ left: target, behavior: reduced ? 'instant' : 'smooth' })
      }
    }
    focusAfterMove.current = null
  }, [photos, reduced])

  function moveWithButton(from, to, control) {
    if (editingDisabled || to < 0 || to >= photos.length) return
    focusAfterMove.current = control
    movePhoto(from, to)
    announce(photos[from], to)
  }

  return (
    <form className="admin-simple-form" onSubmit={(event) => {
      event.preventDefault()
      if (changed && !editingDisabled) onSave(photos.map((photo) => photo.id))
    }}>
      <p>Swipe to browse. On touchscreens, hold a photo to pick it up, then drag sideways. You can also use the arrow buttons.</p>
      <div className="admin-photo-order-strip">
        <Motion.ol ref={strip} layoutScroll className="admin-photo-order-list" role="list" aria-label="Photo sequence">
          {photos.map((photo, index) => {
            const label = photo.caption || `photo ${index + 1}`
            return (
              <Motion.li key={photo.id} layout={reduced ? false : 'position'} transition={{ layout: { type: 'spring', stiffness: 460, damping: 38 } }}
                className="admin-photo-order-tile" data-photo-id={photo.id} data-index={index} data-lifted={preview?.id === photo.id || undefined}>
                <div className="admin-photo-order-thumb" data-photo-drag={!locked || undefined} onContextMenu={(event) => event.preventDefault()}>
                  <img src={photo.url} alt="" loading="lazy" draggable={false} />
                  <span className="admin-photo-order-number" aria-hidden="true">{index + 1}</span>
                  {gallery.coverPath === photo.storagePath && <span className="admin-photo-order-cover">Cover</span>}
                </div>
                <span className="admin-photo-order-caption" title={photo.caption}>{photo.caption || `Photograph ${index + 1}`}</span>
                <div className="admin-photo-order-controls">
                  <button type="button" aria-label={`Move ${label} earlier`} aria-disabled={index === 0} disabled={editingDisabled} onClick={(event) => moveWithButton(index, index - 1, event.currentTarget)}><span aria-hidden="true">←</span></button>
                  <button type="button" aria-label={`Move ${label} later`} aria-disabled={index === photos.length - 1} disabled={editingDisabled} onClick={(event) => moveWithButton(index, index + 1, event.currentTarget)}><span aria-hidden="true">→</span></button>
                </div>
              </Motion.li>
            )
          })}
        </Motion.ol>
        {previewPhoto && <div className="admin-photo-order-drag-layer" aria-hidden="true">
          <Motion.img className="admin-photo-order-preview" src={previewPhoto.url} alt="" style={{ x, width: preview.width, top: preview.top }} />
        </div>}
      </div>
      <span role="status" className="sr-only">{announcement}</span>
      <div className="admin-form-actions">
        <button className="admin-button-secondary" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button className="admin-button-primary" disabled={!changed || editingDisabled}>{busy ? 'Saving…' : 'Save order'}</button>
      </div>
    </form>
  )
}
