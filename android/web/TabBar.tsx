import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { LucideIcon } from 'lucide-react'

type Tab = { page: string; icon: LucideIcon; name: string }

export function TabBar<T extends Tab>({ tabs, active, label, minimize, select }: {
  tabs: readonly T[]; active: string; label: string; minimize: boolean; select: (page: T['page']) => void
}) {
  const [compact, setCompact] = useState(false)
  const gesture = useRef<{ id: number; x: number; index: number; width: number; position: number; dragged: boolean } | null>(null)
  const skipClick = useRef(false)
  const bar = useRef<HTMLElement>(null)
  const activeIndex = tabs.findIndex(tab => tab.page === active)
  const lensStyle = { '--tab-count': tabs.length, '--selected-tab': Math.max(0, activeIndex) * 100 + '%' } as CSSProperties

  function moveLens(root: HTMLElement, position: number) {
    root.style.setProperty('--finger', position * 100 + '%')
    root.dataset.preview = String(Math.round(position))
  }

  function restLens(root: HTMLElement) {
    delete root.dataset.tracking
    delete root.dataset.preview
    root.style.removeProperty('--finger')
  }

  useEffect(() => {
    const root = bar.current!
    const phone = matchMedia('(max-width: 599px)')
    let anchor = window.scrollY
    const reset = () => {
      gesture.current = null
      restLens(root)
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
    return () => {
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', reset)
    }
  }, [active, minimize])

  function press(e: PointerEvent<HTMLElement>) {
    if (!e.isPrimary || e.button !== 0) return
    skipClick.current = false
    if (!matchMedia('(max-width: 599px)').matches) return
    const button = (e.target as Element).closest('button')
    if (!button) return
    const root = e.currentTarget
    const index = Array.from(root.querySelectorAll('button')).indexOf(button as HTMLButtonElement)
    const { width } = button.getBoundingClientRect()
    if (index < 0 || !width) return
    gesture.current = { id: e.pointerId, x: e.clientX, index, width, position: index, dragged: false }
    button.setPointerCapture(e.pointerId)
    root.dataset.tracking = 'press'
    moveLens(root, index)
  }

  function track(e: PointerEvent<HTMLElement>) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId || (!g.dragged && Math.abs(e.clientX - g.x) < 6)) return
    g.dragged = true
    g.position = Math.min(tabs.length - 1, Math.max(0, g.index + (e.clientX - g.x) / g.width))
    e.currentTarget.dataset.tracking = 'drag'
    moveLens(e.currentTarget, g.position)
  }

  function finish(e: PointerEvent<HTMLElement>) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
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

  return <nav ref={bar} className="mobile-nav" aria-label={label} style={lensStyle} data-compact={compact && minimize}
    onPointerDown={press} onPointerMove={track} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    {tabs.map(({ page, icon: Icon, name }) => <button key={page} aria-label={name}
      aria-current={page === active ? 'page' : undefined}
      onClick={e => { if (!e.detail || !skipClick.current) select(page) }}>
      <Icon size={22} aria-hidden="true"/><span>{name}</span>
    </button>)}
  </nav>
}
