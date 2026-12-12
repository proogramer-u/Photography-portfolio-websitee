import { useLayoutEffect, useRef, useState } from 'react'
import SkeletonImage from './SkeletonImage'
import './photo-viewer.css'

export default function PhotoViewer({ images, initialIndex, opener, onClose }) {
  const dialog = useRef(null)
  const touchStart = useRef(null)
  const [index, setIndex] = useState(initialIndex)
  const image = images[index]
  const lastIndex = images.length - 1

  useLayoutEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => {
      element.close()
      if (opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [opener])

  function move(direction) {
    setIndex(current => Math.max(0, Math.min(lastIndex, current + direction)))
  }

  function handleKeyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!direction) return
    event.preventDefault()
    move(direction)
  }

  function startSwipe(event) {
    if (event.pointerType !== 'touch') return
    touchStart.current = event.isPrimary
      ? { id: event.pointerId, x: event.clientX, y: event.clientY }
      : null
  }

  function endSwipe(event) {
    const start = touchStart.current
    if (start?.id !== event.pointerId) return
    touchStart.current = null
    const horizontal = event.clientX - start.x
    const vertical = event.clientY - start.y
    if (Math.abs(horizontal) >= 48 && Math.abs(horizontal) > Math.abs(vertical) * 1.5) {
      move(horizontal < 0 ? 1 : -1)
    }
  }

  return (
    <dialog ref={dialog} className="photo-viewer" aria-label="Full-screen photo viewer" onKeyDown={handleKeyDown} onCancel={(event) => {
      event.preventDefault()
      onClose()
    }}>
      <div className="photo-viewer-layout">
        <header className="photo-viewer-header">
          <span role="status" aria-atomic="true">
            <span className="sr-only">Photo </span>{index + 1}<span aria-hidden="true"> / </span><span className="sr-only"> of </span>{images.length}
          </span>
          <button type="button" className="photo-viewer-button" onClick={onClose}>Close</button>
        </header>
        <div className={`photo-viewer-stage${lastIndex > 0 ? ' has-navigation' : ''}`}>
          {lastIndex > 0 && <button type="button" className="photo-viewer-button photo-viewer-arrow" aria-label="Previous photo" aria-disabled={index === 0} onClick={() => move(-1)}><span aria-hidden="true">‹</span></button>}
          <div className="photo-viewer-image" onPointerDown={startSwipe} onPointerUp={endSwipe} onPointerCancel={() => { touchStart.current = null }}>
            <SkeletonImage variant="viewer" src={image.url} alt={image.caption || `Gallery image ${index + 1}`} decoding="async" draggable={false} />
          </div>
          {lastIndex > 0 && <button type="button" className="photo-viewer-button photo-viewer-arrow" aria-label="Next photo" aria-disabled={index === lastIndex} onClick={() => move(1)}><span aria-hidden="true">›</span></button>}
        </div>
        {image.caption && <p className="photo-viewer-caption">{image.caption}</p>}
      </div>
    </dialog>
  )
}
