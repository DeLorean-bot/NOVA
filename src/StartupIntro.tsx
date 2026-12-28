import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useReducedMotion } from './kit/reduced-motion'
import { t } from './i18n'
import { NovaOrbit } from './NovaOrbit'
import { startupBurn } from './startupBurn'
import './startup-glass.css'

export function StartupIntro({ onDone, mobile = false, playCue }: { playCue?: () => () => void; mobile?: boolean; onDone?: () => void }) {
  const surface = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  useEffect(() => {
    if (reduce || document.documentElement.dataset.motion === 'off') return
    if (mobile) return playCue?.()
    const audio = new Audio(new URL('./assets/nova-start.wav', import.meta.url).href)
    void audio.play().catch(() => {})
    return () => audio.pause()
  }, [mobile, reduce, playCue])
  const [startup, setPhase] = useState<'logo' | 'wordmark' | 'reveal' | 'done'>('logo')
  // All deadlines share one clock. A busy first render cannot accumulate
  // a second delay on each stage or keep the shell inert for another cycle.
  useEffect(() => {
    if (reduce || document.documentElement.dataset.motion === 'off') {
      setPhase('done')
      return
    }
    const charge = 240, burn = 530
    const stop = surface.current && startupBurn(surface.current, performance.now()+charge, burn)
    const timers = [
      window.setTimeout(() => setPhase('wordmark'), 110),
      window.setTimeout(() => setPhase('reveal'), charge),
      window.setTimeout(() => setPhase('done'), charge + burn),
    ]
    return () => { stop?.(); timers.forEach(id => clearTimeout(id)) }
  }, [reduce])
  useEffect(() => { if (startup === 'done') onDone?.() }, [startup, onDone])
  useEffect(() => {
    document.documentElement.dataset.startup = startup
    performance.mark(`nova:startup:${startup}`)
  }, [startup])

  return startup === 'done' ? null : createPortal(<div className="startup-intro" data-mobile={mobile} data-still={reduce} role="status" aria-label={t('Загружаем главную…')} data-phase={startup}>
    <canvas ref={surface} aria-hidden="true"/>
    <div className="intro-wordmark" aria-hidden="true"><NovaOrbit still/><span>NOVA</span></div>
  </div>, document.body)
}
