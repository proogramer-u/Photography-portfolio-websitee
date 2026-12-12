import { useEffect, useEffectEvent, useState } from 'react'
import { useMotionValue } from 'framer-motion'

const holdDelay = 300
const edgeWidth = 44

export default function usePhotoOrderDrag(stripRef, locked, onMove, onFinish) {
  const [preview, setPreview] = useState(null)
  const x = useMotionValue(0)
  const movePhoto = useEffectEvent(onMove)
  const finishMove = useEffectEvent(onFinish)

  useEffect(() => {
    const strip = stripRef.current
    if (locked || !strip) return
    let drag
    let timer
    let frame
    let lastFrame

    function prepare(target, point, kind, pointerId) {
      const thumb = target.closest('[data-photo-drag]')
      const tile = thumb?.parentElement
      if (!tile || tile.parentElement !== strip) return
      drag = { thumb, tile, kind, pointerId, startX: point.clientX, startY: point.clientY, startScroll: strip.scrollLeft }
    }

    function lift() {
      const { tile, thumb, startX } = drag
      const bounds = thumb.getBoundingClientRect()
      const stripBounds = strip.getBoundingClientRect()
      const first = strip.firstElementChild
      drag.startIndex = Number(tile.dataset.index)
      drag.index = drag.startIndex
      // Use layout slots rather than animated tile bounds so a sliding neighbor cannot change the drop threshold.
      drag.firstCenter = first.offsetLeft + first.offsetWidth / 2
      drag.slotWidth = strip.children[1].offsetLeft - first.offsetLeft
      drag.width = bounds.width
      drag.grabOffset = startX - bounds.left
      drag.pointerX = startX
      drag.active = true
      x.set(bounds.left - stripBounds.left)
      setPreview({ id: tile.dataset.photoId, width: bounds.width, top: bounds.top - stripBounds.top })
      frame = requestAnimationFrame(scrollAtEdge)
    }

    function reposition() {
      const bounds = strip.getBoundingClientRect()
      const left = drag.pointerX - bounds.left - drag.grabOffset
      x.set(Math.max(0, Math.min(bounds.width - drag.width, left)))
      const center = strip.scrollLeft + left + drag.width / 2
      const to = Math.max(0, Math.min(strip.children.length - 1, Math.round((center - drag.firstCenter) / drag.slotWidth)))
      if (to === drag.index) return
      movePhoto(drag.index, to)
      drag.index = to
    }

    function scrollAtEdge(now) {
      if (!drag?.active) return
      const elapsed = lastFrame === undefined ? 0 : Math.min(32, now - lastFrame)
      lastFrame = now
      const { left, right } = strip.getBoundingClientRect()
      const localX = drag.pointerX - left
      const edge = Math.max(0, localX - (right - left - edgeWidth)) - Math.max(0, edgeWidth - localX)
      if (Math.abs(drag.pointerX - drag.startX) > 6 && edge) {
        const before = strip.scrollLeft
        const power = Math.max(-1, Math.min(1, edge / edgeWidth))
        strip.scrollLeft += power * elapsed * .85
        if (strip.scrollLeft !== before) reposition()
      }
      frame = requestAnimationFrame(scrollAtEdge)
    }

    function end(cancelled = false) {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      lastFrame = undefined
      const previous = drag
      drag = null
      if (!previous?.active) return
      if (cancelled && previous.index !== previous.startIndex) movePhoto(previous.index, previous.startIndex)
      if (!cancelled && previous.index !== previous.startIndex) finishMove(previous.tile.dataset.photoId, previous.index)
      setPreview(null)
    }

    function pointerDown(event) {
      if (event.pointerType === 'touch' || event.button !== 0 || drag) return
      prepare(event.target, event, 'pointer', event.pointerId)
      if (drag) strip.setPointerCapture(event.pointerId)
    }

    function pointerMove(event) {
      if (drag?.kind !== 'pointer' || event.pointerId !== drag.pointerId) return
      if (!drag.active && Math.abs(event.clientX - drag.startX) < 5) return
      if (!drag.active) lift()
      drag.pointerX = event.clientX
      reposition()
    }

    function pointerEnd(event) {
      if (drag?.kind === 'pointer' && event.pointerId === drag.pointerId) end(event.type !== 'pointerup')
    }

    function touchStart(event) {
      if (event.touches.length !== 1) { end(true); return }
      if (drag) return
      const point = event.touches[0]
      prepare(event.target, point, 'touch', point.identifier)
      if (drag) timer = setTimeout(() => {
        if (Math.abs(strip.scrollLeft - drag.startScroll) < 4) lift()
        else end()
      }, holdDelay)
    }

    function touchMove(event) {
      if (drag?.kind !== 'touch') return
      const point = event.touches[0]
      if (event.touches.length !== 1 || point.identifier !== drag.pointerId) { end(true); return }
      if (!drag.active) {
        // The browser owns ordinary swipes until a stationary touch lifts the tile.
        if (Math.hypot(point.clientX - drag.startX, point.clientY - drag.startY) > 8) end()
        return
      }
      if (!event.cancelable) { end(true); return }
      event.preventDefault()
      drag.pointerX = point.clientX
      reposition()
    }

    function touchEnd(event) {
      if (drag?.kind === 'touch') end(event.type === 'touchcancel')
    }

    strip.addEventListener('pointerdown', pointerDown)
    strip.addEventListener('pointermove', pointerMove)
    strip.addEventListener('pointerup', pointerEnd)
    strip.addEventListener('pointercancel', pointerEnd)
    strip.addEventListener('lostpointercapture', pointerEnd)
    strip.addEventListener('touchstart', touchStart, { passive: true })
    strip.addEventListener('touchmove', touchMove, { passive: false })
    strip.addEventListener('touchend', touchEnd)
    strip.addEventListener('touchcancel', touchEnd)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      strip.removeEventListener('pointerdown', pointerDown)
      strip.removeEventListener('pointermove', pointerMove)
      strip.removeEventListener('pointerup', pointerEnd)
      strip.removeEventListener('pointercancel', pointerEnd)
      strip.removeEventListener('lostpointercapture', pointerEnd)
      strip.removeEventListener('touchstart', touchStart)
      strip.removeEventListener('touchmove', touchMove)
      strip.removeEventListener('touchend', touchEnd)
      strip.removeEventListener('touchcancel', touchEnd)
    }
  }, [locked, stripRef, x])

  return { preview, x }
}
