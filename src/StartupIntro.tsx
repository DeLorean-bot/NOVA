import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useReducedMotion } from './kit/reduced-motion'
import { t } from './i18n'
import { NovaOrbit } from './NovaOrbit'

export function StartupIntro({ ready, onDone, mobile = false, playCue }: { playCue?: () => () => void; ready: boolean; mobile?: boolean; onDone?: () => void }) {
  const reduce = useReducedMotion()
  useEffect(() => {
    if (reduce || document.documentElement.dataset.motion === 'off') return
    if (mobile) return playCue?.()
    const audio = new Audio(new URL('./assets/nova-start.wav', import.meta.url).href)
    void audio.play().catch(() => {})
    return () => audio.pause()
  }, [mobile, reduce, playCue])
  const [assembled, setAssembled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setAssembled(true), 1710)
    return () => clearTimeout(timer)
  }, [])
  const [startup, setPhase] = useState<'logo' | 'wordmark' | 'reveal' | 'done'>('logo')

  useEffect(() => {
    if (startup !== 'logo') return
    const deadline = setTimeout(() => setPhase('wordmark'), reduce ? 850 : 3000)
    return () => clearTimeout(deadline)
  }, [startup, reduce])
  useEffect(() => {
    if (startup !== 'logo' || !ready || (!reduce && !assembled)) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const deadline = setTimeout(() => setPhase('wordmark'), reduce ? 100 : 400)
    let stable = false
    const check = () => {
      if (!active) return
      const content = document.querySelector(mobile ? '.mobile-shell' : '.catalog-results')
      const images = Array.from(content?.querySelectorAll<HTMLImageElement>(mobile ? '.mobile-hero img' : '.hero-image, .movie-grid img[data-poster-ready]') ?? []).filter(image => {
        const rect = image.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth
      })
      const loaded = content && document.fonts.status !== 'loading' && images.every(image =>
        (mobile && image.complete) || image.dataset.posterReady === 'true' || (image.classList.contains('hero-image') && image.complete && image.naturalWidth > 0 && image.naturalWidth >= image.naturalHeight * 1.3))
      if (loaded && stable) {
        void Promise.allSettled(images.map(image => image.decode())).then(() => { if (active) setPhase('wordmark') })
        return
      }
      stable = Boolean(loaded)
      timer = setTimeout(check, 80)
    }
    check()
    return () => { active = false; clearTimeout(timer); clearTimeout(deadline) }
  }, [ready, startup, assembled, reduce, mobile])
  useEffect(() => {
    if (startup !== 'wordmark' && startup !== 'reveal') return
    const timer = setTimeout(() => {
      if (startup === 'wordmark') setPhase('reveal')
      else setPhase('done')
    }, reduce ? 0 : startup === 'wordmark' ? 420 : 240)
    return () => clearTimeout(timer)
  }, [startup, reduce])
  useEffect(() => { if (startup === 'done') onDone?.() }, [startup, onDone])
  useEffect(() => {
    document.documentElement.dataset.startup = startup
    performance.mark(`nova:startup:${startup}`)
  }, [startup])

  return startup === 'done' ? null : createPortal(<div className="startup-intro" data-mobile={mobile} data-still={reduce} role="status" aria-label={t('Загружаем главную…')} data-phase={startup}>
    <div className="intro-wordmark" aria-hidden="true"><NovaOrbit still={reduce}/><span>NOVA</span></div>
  </div>, document.body)
}
