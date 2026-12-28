import { useEffect, useRef, useState, type RefObject } from 'react'
import { useReducedMotion } from './kit/reduced-motion'

type Box = { x: number; y: number; width: number; height: number; key: string }

/** One surface follows hover/focus; leaving the track restores the actual selection. */
export function SelectionHighlight({ container, value, axis = 'vertical', instant = false, scrub = false, layoutKey = '', className = '' }: {
  container: RefObject<HTMLElement | null>; value: string | null
  axis?: 'vertical' | 'horizontal'; instant?: boolean; scrub?: boolean; layoutKey?: string; className?: string
}) {
  const reduced = useReducedMotion()
  const [box, setBox] = useState<Box | null>(null), [ready, setReady] = useState(false)
  const [phase, setPhase] = useState<'hidden' | 'enter' | 'move'>('hidden')
  const suppressClick = useRef(false)
  const visible = phase !== 'hidden'
  const hovered = useRef<HTMLElement | null>(null), focused = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const root = container.current
    if (!root) return
    const usable = (node: HTMLElement | null) => node && root.contains(node) && !node.matches(':disabled,[aria-disabled="true"]') ? node : null
    const selected = () => value === null ? null : root.querySelector<HTMLElement>(`[data-selection-key="${CSS.escape(value)}"]`)
    const measure = () => {
      const node = scrub ? (press ? usable(hovered.current) : null) || selected() : axis === 'horizontal' ? (document.documentElement.dataset.input === 'keyboard' ? usable(focused.current) : usable(hovered.current)) || selected() : selected()
      // Keep the last rectangle while fading. Enter directly at the new target.
      if (!node || !node.offsetWidth || !node.offsetHeight) { setPhase('hidden'); return }
      setPhase(old => old === 'hidden' ? 'enter' : 'move')
      const next = { x: node.offsetLeft, y: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight, key: node.dataset.selectionKey || '' }
      setBox(old => old && old.x === next.x && old.y === next.y && old.width === next.width && old.height === next.height && old.key === next.key ? old : next)
    }
    const target = (event: Event) => usable((event.target as Element).closest<HTMLElement>('[data-selection-key]'))
    let press: { id: number; x: number; origin: HTMLElement; left: number; offset: number; limit: number; pad: number } | null = null
    const hit = (event: PointerEvent) => usable(document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-selection-key]') ?? null)
    const move = (event: PointerEvent) => {
      if (!event.isPrimary) return
      if (scrub && event.type === 'pointerdown' && event.button === 0) {
        suppressClick.current = false
        const origin = target(event)
        if (origin) {
          const pad = root.querySelector<HTMLElement>('[data-selection-key]')?.offsetLeft ?? 0
          press = { id: event.pointerId, x: event.clientX, origin, pad,
            left: event.clientX - origin.offsetLeft,
            offset: event.clientX - origin.getBoundingClientRect().left - origin.offsetWidth / 2,
            limit: root.clientWidth - origin.offsetWidth - pad }
          root.dataset.tracking = 'press'
          // Mouse capture can be lost when native window controls take the pointer.
          // Keep a release listener outside the bar until this gesture finishes.
          if (event.pointerType === 'mouse') {
            window.addEventListener('pointerup', outsideRelease, true)
            window.addEventListener('pointercancel', cancel, true)
          } else origin.setPointerCapture(event.pointerId)
        }
      }
      const tracking = press?.id === event.pointerId
      if (event.pointerType === 'touch' && event.type !== 'pointerdown' && !tracking) return
      if (scrub && !tracking) return
      if (press && tracking && (root.dataset.tracking === 'drag' || Math.abs(event.clientX - press.x) > 6)) {
        if (root.dataset.tracking !== 'drag') root.dataset.tracking = 'drag'
        // Preserve the grab point, easing towards the cursor as the drag travels.
        const travel = Math.min(1, Math.abs(event.clientX - press.x) / press.origin.offsetWidth)
        const x = Math.min(press.limit, Math.max(press.pad, event.clientX - press.left + press.offset * travel))
        root.style.setProperty('--drag-x', x + 'px')
        const position = (x - press.pad) / press.origin.offsetWidth
        root.style.setProperty('--glint', (50 + Math.sin(position * Math.PI) * 24) + '%')
      }
      const next = tracking ? hit(event) : target(event)
      // Padding and separators belong to the same track. Only leaving the
      // entire container should return to the selected item.
      if (!next || hovered.current === next) return
      hovered.current = next
      if (scrub) {
        root.querySelector('[data-preview]')?.removeAttribute('data-preview')
        next.setAttribute('data-preview', '')
      }
      measure()
    }
    const leave = () => {
      if (press) return
      hovered.current = null
      measure()
    }
    const outsideRelease = (event: PointerEvent) => {
      if (!root.contains(event.target as Node)) release(event)
    }
    const resetPress = () => {
      window.removeEventListener('pointerup', outsideRelease, true)
      window.removeEventListener('pointercancel', cancel, true)
      press = null
      hovered.current = null
      root.querySelector('[data-preview]')?.removeAttribute('data-preview')
      delete root.dataset.tracking
      root.style.removeProperty('--drag-x')
      root.style.removeProperty('--glint')
    }
    const cancel = () => {
      resetPress()
      leave()
    }
    const release = (event: PointerEvent) => {
      if (press && press.id === event.pointerId) {
        const end = hit(event)
        suppressClick.current = end !== press.origin
        resetPress()
        if (suppressClick.current && end) end.click()
        measure()
      }
      if (event.pointerType === 'touch') leave()
    }
    const blockDuplicate = (event: MouseEvent) => {
      if (suppressClick.current && event.detail) {
        suppressClick.current = false
        event.preventDefault()
        event.stopPropagation()
      }
    }
    const lost = () => { if (press) cancel() }
    if (scrub) {
      root.addEventListener('click', blockDuplicate, true)
      root.addEventListener('lostpointercapture', lost)
      window.addEventListener('blur', cancel)
    }
    const focus = (event: FocusEvent) => {
      if (document.documentElement.dataset.input === 'keyboard') hovered.current = null
      focused.current = target(event)
      measure()
    }
    const blur = (event: FocusEvent) => { if (!root.contains(event.relatedTarget as Node | null)) { focused.current = null; measure() } }
    if (axis === 'horizontal') {
      root.addEventListener('pointerdown', move); root.addEventListener('pointerup', release)
      root.addEventListener('pointermove', move); root.addEventListener('pointerleave', leave)
      root.addEventListener('pointercancel', cancel)
      root.addEventListener('focusin', focus); root.addEventListener('focusout', blur)
    }
    if (document.activeElement && root.contains(document.activeElement)) focused.current = usable(document.activeElement.closest<HTMLElement>('[data-selection-key]'))
    measure()
    const frame = requestAnimationFrame(() => setReady(true))
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    root.querySelectorAll<HTMLElement>('[data-selection-key]').forEach(item => observer.observe(item))
    return () => {
      cancelAnimationFrame(frame); observer.disconnect()
      root.removeEventListener('pointerdown', move); root.removeEventListener('pointerup', release)
      root.removeEventListener('pointermove', move); root.removeEventListener('pointerleave', leave)
      root.removeEventListener('pointercancel', cancel)
      if (scrub) {
        resetPress()
        root.removeEventListener('click', blockDuplicate, true)
        root.removeEventListener('lostpointercapture', lost)
        window.removeEventListener('blur', cancel)
      }
      root.removeEventListener('focusin', focus); root.removeEventListener('focusout', blur)
    }
  }, [container, value, axis, layoutKey, scrub])
  return <span aria-hidden="true" className={className || 'selection-highlight'} data-axis={axis} data-visible={visible} data-phase={phase} data-instant={reduced || !ready || (instant && document.documentElement.dataset.input !== 'pointer')} data-target={visible ? box?.key : undefined}
    style={{ width: axis === 'vertical' ? '100%' : box?.width ?? 0, height: box?.height ?? 44, translate: scrub ? `var(--drag-x, ${box?.x ?? 0}px) ${box?.y ?? 0}px` : undefined,
      transform: scrub ? undefined : `translate(${axis === 'vertical' ? 0 : box?.x ?? 0}px,${box?.y ?? 0}px)` }} />
}
