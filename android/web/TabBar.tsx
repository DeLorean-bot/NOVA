import { LiquidGlass } from '../../src/LiquidGlass'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { LucideIcon } from 'lucide-react'

type Tab = { page: string; icon: LucideIcon; name: string }

export function TabBar<T extends Tab>({ tabs, active, label, minimize, select }: {
  tabs: readonly T[]; active: string; label: string; minimize: boolean; select: (page: T['page']) => void
}) {
  const [compact, setCompact] = useState(false)
  const gesture = useRef<{ id: number; x: number; buttons: HTMLButtonElement[]; position: number; dragged: boolean } | null>(null)
  const skipClick = useRef(false)
  const bar = useRef<HTMLElement>(null)
  // The trailing search action has its own glass surface and a smaller hit area.
  const primaryCount = tabs.length - 1
  const activeIndex = tabs.findIndex(tab => tab.page === active)
  const lensStyle = { '--tab-count': primaryCount, '--selected-tab': Math.min(primaryCount - 1, Math.max(0, activeIndex)) * 100 + '%' } as CSSProperties

  function moveLens(root: HTMLElement, position: number) {
    const bounded = Math.min(primaryCount - 1, position)
    root.style.setProperty('--finger', bounded * 100 + '%')
    root.style.setProperty('--glint', (50 + (bounded - Math.round(bounded)) * 80) + '%')
    const buttons = gesture.current?.buttons
    if (!buttons) return
    const next = buttons[Math.round(position)]
    if (next && !next.hasAttribute('data-preview')) {
      root.querySelector('[data-preview]')?.removeAttribute('data-preview')
      next.setAttribute('data-preview', '')
    }
  }

  function restLens(root: HTMLElement) {
    delete root.dataset.tracking
    root.querySelector('[data-preview]')?.removeAttribute('data-preview')
    root.style.removeProperty('--finger')
    root.style.removeProperty('--glint')
  }

  useEffect(() => {
    const root = bar.current!
    const phone = matchMedia('(max-width: 599px)')
    let anchor = window.scrollY
    const cancel = () => {
      if (gesture.current) skipClick.current = true
      gesture.current = null
      restLens(root)
    }
    const reset = () => {
      cancel()
      anchor = window.scrollY
      setCompact(false)
    }
    // Measure cumulative travel so small reversals during momentum don't toggle the bar.
    const scroll = () => {
      const y = Math.max(0, window.scrollY)
      if (phone.matches && !gesture.current) {
        if (y < 48 || y < anchor - 18) setCompact(false)
        else if (y > 96 && y > anchor + 32) setCompact(true)
        else return
      }
      anchor = y
    }
    reset()
    if (minimize) window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', reset)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', reset)
      window.removeEventListener('blur', cancel)
    }
  }, [active, minimize])

  function press(e: PointerEvent<HTMLElement>) {
    if (gesture.current || !e.isPrimary || e.button !== 0) return
    skipClick.current = false
    const button = (e.target as Element).closest('button')
    if (!button) return
    const root = e.currentTarget
    const buttons = Array.from(root.querySelectorAll('button'))
    const index = buttons.indexOf(button)
    if (index < 0) return
    gesture.current = { id: e.pointerId, x: e.clientX, buttons, position: index, dragged: false }
    button.setPointerCapture(e.pointerId)
    root.dataset.tracking = 'press'
    moveLens(root, index)
  }

  function track(e: PointerEvent<HTMLElement>) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId || (!g.dragged && Math.abs(e.clientX - g.x) < 6)) return
    g.dragged = true
    // Measure against the live bar, including while its compact animation is settling.
    const { left, width } = g.buttons[0].getBoundingClientRect()
    if (!width) return
    const search = g.buttons[primaryCount].getBoundingClientRect()
    g.position = e.clientX >= search.left - 4 ? primaryCount
      : Math.min(primaryCount - 1, Math.max(0, (e.clientX - left) / width - 0.5))
    e.currentTarget.dataset.tracking = 'drag'
    moveLens(e.currentTarget, g.position)
  }

  function finish(e: PointerEvent<HTMLElement>) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (e.type === 'pointerup' && g.dragged) track(e)
    const root = e.currentTarget
    gesture.current = null
    restLens(root)
    const rect = root.getBoundingClientRect()
    const cancel = e.type !== 'pointerup' || e.clientY < rect.top - 16 || e.clientY > rect.bottom + 16 ||
      e.clientX < rect.left || e.clientX > rect.right
    skipClick.current = g.dragged || cancel
    if (g.dragged && !cancel) {
      select(tabs[Math.round(g.position)].page)
    }
  }

  return <LiquidGlass surface="dock" ref={bar} className="mobile-nav" aria-label={label} style={lensStyle} data-compact={compact && minimize}
    onPointerDown={press} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    {tabs.map(({ page, icon: Icon, name }) => <button key={page} aria-label={name} data-tab={page}
      aria-current={page === active ? 'page' : undefined}
      onClick={e => { if (!e.detail || !skipClick.current) select(page) }}>
      <Icon size={page === 'search' ? 25 : 22} aria-hidden="true"/>{page !== 'search' && <span>{name}</span>}
    </button>)}
  </LiquidGlass>
}
