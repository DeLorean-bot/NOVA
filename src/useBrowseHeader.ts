import { useLayoutEffect, type RefObject } from 'react'
import { useReducedMotion } from './kit/reduced-motion'

const controls = '.app-header, .home-tools, .mobile-chrome'
const pinned = '.app-header [aria-expanded=true], .mobile-chrome details[open], dialog[open], .docs-search-panel, .tabbar'

export function useBrowseHeader(active: boolean, viewport?: RefObject<HTMLElement | null>) {
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    if (!active || reduced) return
    const target = viewport?.current ?? window
    const root = document.documentElement
    const readTop = () => Math.max(0, viewport?.current?.scrollTop ?? window.scrollY)
    let last = readTop()
    let travel = 0
    let hidden = false
    let idle: number | undefined

    function reveal() {
      window.clearTimeout(idle)
      travel = 0
      if (hidden) root.removeAttribute('data-browse-away')
      hidden = false
    }

    function scroll() {
      const top = readTop()
      const delta = top - last
      last = top
      if (top < 72) return reveal()
      if (!delta) return
      // Accumulate small trackpad deltas, discarding jitter on a reversal.
      if (Math.sign(delta) !== Math.sign(travel)) travel = 0
      travel += delta
      if (travel <= -7) return reveal()
      if (!hidden && travel >= 26) {
        const focus = document.activeElement
        if (document.querySelector(pinned) || (focus?.matches(':focus-visible') && focus.closest(controls))) return reveal()
        root.setAttribute('data-browse-away', '')
        hidden = true
      }
      window.clearTimeout(idle)
      idle = window.setTimeout(reveal, 320)
    }

    function onPointer(event: PointerEvent) {
      if (hidden && event.pointerType === 'mouse' && event.clientY <= 108) reveal()
    }
    function onFocus(event: FocusEvent) {
      if (event.target instanceof Element && event.target.closest(controls)) reveal()
    }
    target.addEventListener('scroll', scroll, { passive: true })
    document.addEventListener('pointermove', onPointer, { passive: true })
    document.addEventListener('focusin', onFocus)
    document.addEventListener('keydown', reveal)
    return () => {
      reveal()
      target.removeEventListener('scroll', scroll)
      document.removeEventListener('pointermove', onPointer)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('keydown', reveal)
    }
  }, [active, reduced, viewport])
}
