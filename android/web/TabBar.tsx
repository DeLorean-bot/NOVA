import { LiquidGlass } from '../../src/LiquidGlass'
import { useEffect, useState } from 'react'

type Tab = { page: 'home' | 'library' | 'search'; name: string }

export function TabBar<T extends Tab>({ tabs, active, label, minimize, select }: {
  tabs: readonly T[]; active: string; label: string; minimize: boolean; select: (page: T['page']) => void
}) {
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const phone = matchMedia('(max-width: 599px)')
    let anchor = window.scrollY
    const reset = () => {
      anchor = window.scrollY
      setCompact(false)
    }
    // Measure cumulative travel so small reversals during momentum don't toggle the bar.
    const scroll = () => {
      const y = Math.max(0, window.scrollY)
      if (phone.matches && !document.querySelector('.nova-dock[data-dragging]:not([inert])')) {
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

  return <LiquidGlass surface="dock" label={label} compact={compact && minimize}
    active={active} tabs={tabs} select={select}/>
}
