import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import SkeletonImage from './SkeletonImage'

const zoomTiming = { duration: 620, easing: 'cubic-bezier(.42,0,.2,1)', fill: 'both' }
const fadeTiming = { duration: 220, easing: 'ease-out', fill: 'both' }

// The image element fills the thumbnail frame; measure only its visible, uncropped pixels.
function thumbnailBounds(thumbnail, image) {
  if (!thumbnail || !image?.naturalWidth) return null
  const frame = thumbnail.getBoundingClientRect()
  const scale = Math.min(frame.width / image.naturalWidth, frame.height / image.naturalHeight)
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  return { left: frame.left + (frame.width - width) / 2, top: frame.top + (frame.height - height) / 2, width, height }
}

function animateOverview(dialog, panel, { opening, source, from, to, hidden }) {
  const zoom = from?.width && from.height && to?.width && to.height
  const fade = opening ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }]
  const animations = [panel.animate(fade, zoom ? zoomTiming : fadeTiming)]
  let flight
  if (zoom) {
    flight = new Image()
    flight.src = source.currentSrc || source.src
    flight.alt = ''
    flight.className = 'gallery-overview-flight'
    Object.assign(flight.style, {
      left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
    })
    dialog.append(flight)
    hidden.forEach((image) => { image.style.visibility = 'hidden' })
    animations.push(flight.animate([
      { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` },
      { transform: 'none' },
    ], zoomTiming))
  }
  return {
    finished: Promise.allSettled(animations.map((animation) => animation.finished)),
    cancel() {
      animations.forEach((animation) => animation.cancel())
      if (flight) {
        flight.remove()
        hidden.forEach((image) => { image.style.visibility = '' })
      }
    },
  }
}

async function waitForPhoto(getPhoto) {
  const deadline = performance.now() + 200
  let photo = getPhoto()
  while (!photo && performance.now() < deadline) {
    await new Promise(requestAnimationFrame)
    photo = getPhoto()
  }
  return photo
}

export default function GalleryPhotoOverview({ images, current, getLoadedPhoto, onSelect, reduced }) {
  const dialog = useRef(null)
  const panel = useRef(null)
  const opener = useRef(null)
  const tiles = useRef([])
  const transition = useRef(null)
  const selecting = useRef(false)
  const [hasOpened, setHasOpened] = useState(false)

  useEffect(() => () => {
    transition.current?.cancel()
    transition.current = null
  }, [])

  function cancelTransition() {
    transition.current?.cancel()
    transition.current = null
  }

  function dismiss() {
    if (selecting.current) return
    cancelTransition()
    dialog.current.close()
    opener.current.focus({ preventScroll: true })
  }

  async function open() {
    const element = dialog.current
    const photo = getLoadedPhoto(current)
    const from = photo?.getBoundingClientRect()
    // Mount before opening so the grid can be measured without an empty frame.
    if (!hasOpened) flushSync(() => setHasOpened(true))
    element.showModal()
    const tile = tiles.current[current]
    const thumbnail = tile?.querySelector('img')
    tile?.scrollIntoView({ block: 'nearest' })
    tile?.focus({ preventScroll: true })
    if (reduced) return
    const motion = animateOverview(element, panel.current, {
      opening: true, source: photo, from, to: thumbnailBounds(thumbnail, photo), hidden: [photo, thumbnail],
    })
    transition.current = motion
    await motion.finished
    if (transition.current === motion) cancelTransition()
  }

  async function select(index) {
    if (selecting.current) return
    selecting.current = true
    cancelTransition()
    const element = dialog.current
    const thumbnail = tiles.current[index]?.querySelector('img')
    const from = thumbnailBounds(thumbnail, thumbnail)
    try {
      onSelect(index)
      if (!reduced) {
        const photo = from && await waitForPhoto(() => getLoadedPhoto(index))
        if (!element.isConnected || !element.open) return
        const motion = animateOverview(element, panel.current, {
          opening: false, source: thumbnail, from, to: photo?.getBoundingClientRect(), hidden: [thumbnail, photo],
        })
        transition.current = motion
        await motion.finished
      }
      if (element.open) element.close()
      opener.current?.focus({ preventScroll: true })
    } finally {
      cancelTransition()
      selecting.current = false
    }
  }

  return <>
    <button ref={opener} type="button" className="gallery-overview-trigger" aria-haspopup="dialog" onClick={open}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
        <path d="M1.5 1.5h5v5h-5zM9.5 1.5h5v5h-5zM1.5 9.5h5v5h-5zM9.5 9.5h5v5h-5z" />
      </svg>
      View all photos
    </button>
    <dialog ref={dialog} className="gallery-overview" aria-label="All gallery photos" onCancel={(event) => {
      event.preventDefault()
      dismiss()
    }}>
      <div ref={panel} className="gallery-overview-panel">
        <header className="gallery-overview-header">
          <button type="button" className="gallery-overview-close" onClick={dismiss}>Close</button>
        </header>
        <div className="gallery-overview-body">
          {hasOpened && <ol className="gallery-overview-grid">
            {images.map((image, index) => <li key={image.id || image.url || index}>
              <button
                ref={(element) => { tiles.current[index] = element }}
                type="button"
                className="gallery-overview-tile"
                data-gallery-photo={index + 1}
                aria-current={index === current ? 'true' : undefined}
                aria-label={`View photo ${index + 1}${image.caption ? `: ${image.caption}` : ''}`}
                onClick={() => select(index)}
              >
                <SkeletonImage variant="overview" src={image.url} alt="" loading={index === current ? 'eager' : 'lazy'} decoding="async" />
                <span aria-hidden="true">{index + 1}</span>
              </button>
            </li>)}
          </ol>}
        </div>
      </div>
    </dialog>
  </>
}
