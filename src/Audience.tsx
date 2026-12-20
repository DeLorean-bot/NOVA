import { useSyncExternalStore } from 'react'
import { t } from './i18n'
const key = 'nova.audience.enabled'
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
  return <label><input type="checkbox" checked={checked} onChange={event => {
    localStorage.setItem(key,event.target.checked ? '1' : '0')
    window.dispatchEvent(new Event(change))
  }}/> {t('Статистика запусков в Яндекс Метрике')}</label>
}
export function Audience({platform}: {platform:'windows'|'android'}) {
  const checked = useSyncExternalStore(subscribe,enabled)
  return checked ? <iframe hidden aria-hidden="true" tabIndex={-1} title="NOVA"
    sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer"
    src={'https://delorean-bot.github.io/NOVA/audience.html?'+platform}/> : null
}
