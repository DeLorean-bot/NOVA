import { forwardRef, useEffect, useRef, type ComponentPropsWithoutRef } from 'react'
import { useReducedMotion } from './kit/reduced-motion'

type Props = ComponentPropsWithoutRef<'nav'> & { surface: 'toolbar' | 'dock' }

// The backdrop lives behind the controls. Moving the light never transforms text.
export const LiquidGlass = forwardRef<HTMLElement, Props>(function LiquidGlass(
  { surface, onPointerMove, children, ...props }, ref
) {
  const reduced = useReducedMotion()
  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return <nav {...props} ref={ref} data-liquid={surface} onPointerMove={event => {
    onPointerMove?.(event)
    if (reduced || event.pointerType !== 'mouse') return
    const node = event.currentTarget
    const x = event.clientX
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      node.style.setProperty('--light-x', Math.round(x - node.getBoundingClientRect().left) + 'px')
    })
  }}>{children}</nav>
})
