import { useEffect, useRef, useSyncExternalStore } from 'react'
import { t } from './i18n'
const key = 'nova.audience.users.enabled'
const audienceIdKey = 'nova.audience.id'
const metricsOrigin = 'https://delorean-bot.github.io'
function identify(frame: HTMLIFrameElement) {
  if (!enabled()) return
  let id = localStorage.getItem(audienceIdKey)
  const returning = Boolean(id)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(audienceIdKey,id)
  }
  frame.contentWindow?.postMessage({type:'nova:audience',id,returning},metricsOrigin)
}
const change = 'nova:audience-change'
function subscribe(update: () => void) {
  window.addEventListener(change,update)
  return () => window.removeEventListener(change,update)
}
function enabled() {
  try { return localStorage.getItem(key) === '1' } catch { return false }
}
export function AudienceSetting() {
  const checked = useSyncExternalStore(subscribe,enabled)
  return <label className="nova-option"><input role="switch" type="checkbox" checked={checked} onChange={event => {
    localStorage.setItem(key,event.target.checked ? '1' : '0')
    if (!event.target.checked) localStorage.removeItem(audienceIdKey)
    window.dispatchEvent(new Event(change))
  }}/> {t('Статистика аудитории в Яндекс Метрике (случайный ID установки)')}</label>
}
export function goal(detail: 'watch_start' | 'watch_complete' | 'rate' | 'login' | 'register') {
  window.dispatchEvent(new CustomEvent('nova:goal', {detail}))
}
export function Audience({platform}: {platform:'windows'|'android'}) {
  const checked = useSyncExternalStore(subscribe,enabled)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    if (!checked) return
    const send = (event: Event) => {
      if (enabled()) frame.current?.contentWindow?.postMessage({
        type:'nova:goal', goal:(event as CustomEvent).detail
      }, metricsOrigin)
    }
    window.addEventListener('nova:goal',send)
    return () => window.removeEventListener('nova:goal',send)
  },[checked])
  return checked ? <iframe ref={frame} hidden aria-hidden="true" tabIndex={-1} title="NOVA"
    onLoad={event=>identify(event.currentTarget)}
    sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer"
    src={'https://delorean-bot.github.io/NOVA/audience.html?'+platform}/> : null
}
