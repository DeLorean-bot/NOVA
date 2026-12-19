import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useReducedMotion } from './kit/reduced-motion'

/** Transition between sections without moving text, scroll position or portal anchors. */
export function useSectionTransition(target: RefObject<HTMLElement | null>, section: string, instant = false) {
  const reduced = useReducedMotion()
  const previous = useRef(section)
  const animation = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const node = target.current, before = previous.current
    previous.current = section
    // Sample before cancellation so a second navigation continues from the
    // current visual state instead of flashing back to the first keyframe.
    const opacity = node && animation.current ? getComputedStyle(node).opacity : undefined
    animation.current?.cancel()
    animation.current = null
    if (!node || reduced || (instant && document.documentElement.dataset.input !== 'pointer') || document.documentElement.dataset.input === 'keyboard' || before === section) return
    const next = node.animate([
      { opacity: opacity ?? .55 },
      { opacity: 1 },
    ], { duration: 180, easing: getComputedStyle(node).getPropertyValue('--ease-out').trim() || 'ease-out' })
    animation.current = next
    next.finished.then(() => { if (animation.current === next) animation.current = null }).catch(() => {})
  }, [target, section, instant, reduced])

  useLayoutEffect(() => () => animation.current?.cancel(), [])
}
