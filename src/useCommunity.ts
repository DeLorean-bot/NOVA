import { useEffect, useState } from 'react'
import type { CommunityTitle } from './types'

export function useCommunity(active: boolean, pending: boolean) {
  const [titles, setTitles] = useState<CommunityTitle[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!active || !window.kadr) return
    let alive = true, busy = false
    const load = async (showLoading = false) => {
      if (busy || document.hidden || !navigator.onLine) return
      busy = true
      if (showLoading) setStatus(status => status === 'ready' ? status : 'loading')
      try {
        const result = await window.kadr!.communityTop()
        if (alive) { setTitles(result); setStatus('ready') }
      } catch {
        if (alive) setStatus('error')
      }
      finally { busy = false }
    }
    void load(true)
    const reconnect = () => { void load() }
    document.addEventListener('visibilitychange', reconnect)
    window.addEventListener('online', reconnect)
    const timer = setInterval(reconnect, 120_000)
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", reconnect); window.removeEventListener('online', reconnect) }
  }, [active, pending, refresh])
  return { titles, status, refresh: () => setRefresh(value => value + 1) }
}
