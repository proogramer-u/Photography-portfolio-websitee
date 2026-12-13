import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion as Motion, useReducedMotion } from 'framer-motion'
import './photo-viewer.css'

const interval = 5000

export default function PhotoViewer({ images, initialIndex, opener, onClose }) {
  const dialog = useRef(null)
  const stage = useRef(null)
  const touchStart = useRef(null)
  const idleTimer = useRef(null)
  const reduced = useReducedMotion()
  const [index, setIndex] = useState(null)
  const [step, setStep] = useState(null)
  const [playing, setPlaying] = useState(images.length > 1)
  const [captions, setCaptions] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const canPlay = images.length > 1 && !exhausted
  const photo = images[index]

  useLayoutEffect(() => {
    const element = dialog.current
    const screen = stage.current
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === screen)
    }
    element.showModal()
    screen.focus()
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen)
      const leaving = document.fullscreenElement === screen ? document.exitFullscreen() : null
      element.close()
      const restore = () => {
        if (opener.isConnected && !document.querySelector('dialog[open]')) opener.focus({ preventScroll: true })
      }
      if (leaving) leaving.then(restore, restore)
      else restore()
    }
  }, [opener])

  // Decode ahead while the current frame stays visible. Pausing, stepping or
  // closing invalidates both the clock and any outstanding image load.
  useEffect(() => {
    if (exhausted || (index !== null && !playing && !step)) return
    let cancelled = false
    let timer
    let pending
    const deadline = performance.now() + (index === null || step ? 0 : interval)

    async function prepare() {
      const direction = step?.direction ?? 1
      let next = index ?? (step ? initialIndex : initialIndex - 1)
      for (let attempt = 0; attempt < images.length; attempt++) {
        next = (next + direction + images.length) % images.length
        if (next === index) break
        pending = new Image()
        pending.src = images[next].url
        try {
          await pending.decode()
        } catch {
          if (cancelled) return
          continue
        }
        if (cancelled) return
        timer = setTimeout(() => {
          setIndex(next)
          setStep(null)
        }, Math.max(0, deadline - performance.now()))
        return
      }
      setExhausted(true)
      setPlaying(false)
    }

    prepare()
    return () => {
      cancelled = true
      clearTimeout(timer)
      pending?.removeAttribute('src')
    }
  }, [images, initialIndex, index, step, playing, exhausted])

  function showTemporarily() {
    clearTimeout(idleTimer.current)
    setControlsVisible(true)
    idleTimer.current = setTimeout(() => setControlsVisible(false), 2500)
  }

  function handleHover(event) {
    if (event.pointerType !== 'mouse') return
    clearTimeout(idleTimer.current)
    setControlsVisible(event.clientY <= 72 || Boolean(event.target.closest('.exhibition-controls, .exhibition-close')))
  }

  useEffect(() => () => clearTimeout(idleTimer.current), [])

  function move(direction) {
    if (!canPlay) return
    setPlaying(false)
    setStep({ direction })
  }

  function startSwipe(event) {
    if (event.pointerType !== 'touch') return
    touchStart.current = event.isPrimary && event.target.closest('.exhibition-frame')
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

  function keyDown(event) {
    if (event.key !== 'Escape') showTemporarily()
    if (!canPlay || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      move(event.key === 'ArrowLeft' ? -1 : 1)
    } else if (event.code === 'Space' && event.target === stage.current) {
      event.preventDefault()
      if (!event.repeat) setPlaying(value => !value)
    }
  }

  async function toggleFullscreen() {
    try {
      if (fullscreen) await document.exitFullscreen()
      else await stage.current.requestFullscreen()
    } catch {
      setFullscreenError(true)
    }
  }

  return (
    <dialog ref={dialog} aria-label="Full-screen photo viewer" className="exhibition-dialog"
      onCancel={event => { event.preventDefault(); onClose() }}>
      <div ref={stage} tabIndex={-1} className="exhibition-stage" onKeyDown={keyDown}
        onPointerMove={handleHover} onPointerLeave={event => { if (event.pointerType === 'mouse') setControlsVisible(false) }}
        onPointerDown={event => {
          if (event.pointerType !== 'mouse') showTemporarily()
          startSwipe(event)
        }}
        onPointerUp={endSwipe} onPointerCancel={() => { touchStart.current = null }}>
        <AnimatePresence initial={false}>
          {photo && <Motion.img key={photo.id || photo.url} src={photo.url} alt={photo.caption || `Photograph ${index + 1}`}
            className="exhibition-frame" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : .55, ease: 'easeInOut' }} />}
        </AnimatePresence>
        {!photo && (exhausted ? <p role="alert">No photos could be loaded. Close and try again.</p> : <p role="status">Loading photo…</p>)}
        {captions && photo?.caption && <p key={index} className="exhibition-caption">{photo.caption}</p>}
        <button type="button" className="exhibition-close" onClick={onClose}>Close</button>
        <div className="exhibition-controls" data-visible={controlsVisible}>
          {photo && <span aria-live={playing ? 'off' : 'polite'}>{index + 1} / {images.length}</span>}
          {canPlay && <>
            <button type="button" onClick={() => move(-1)}>Previous</button>
            <button type="button" onClick={() => setPlaying(value => !value)}>{playing ? 'Pause' : 'Play'}</button>
            <button type="button" onClick={() => move(1)}>Next</button>
          </>}
          {images.some(image => image.caption) && <button type="button" onClick={() => setCaptions(value => !value)}>{captions ? 'Hide captions' : 'Show captions'}</button>}
          {document.fullscreenEnabled && !fullscreenError && <button type="button" onClick={toggleFullscreen}>{fullscreen ? 'Windowed' : 'Full screen'}</button>}
        </div>
      </div>
    </dialog>
  )
}
