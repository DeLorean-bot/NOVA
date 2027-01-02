import { AccountSecurity } from './AccountSecurity'
import { Switch, Button as GlassButton } from 'glisse'
import cloud from './nova-cloud.json'
import { goal } from './Audience'
import { useEffect, useRef, useState } from 'react'
import { createClient, type User } from '@supabase/supabase-js'
import type { Movie } from './types'
import { getLanguage } from './i18n'
import './live-community.css'

const env = (import.meta as ImportMeta & {env: Record<string,string>}).env
const url = env.VITE_NOVA_SUPABASE_URL || cloud.url
const key = env.VITE_NOVA_SUPABASE_PUBLISHABLE_KEY || cloud.publishableKey
export const client = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) && key?.startsWith('sb_publishable_')
  ? createClient(url, key, { auth: { detectSessionInUrl: false, flowType:'pkce' } }) : null
const label = (ru: string, en: string) => getLanguage() === 'en' ? en : ru
const preference = (id: string) => 'nova.share.live.' + id
const changed = 'nova:presence-change'

type Live = {
  trending: number[]
  admin?: {
    windows: number; android: number; accounts: number; online: number; watching: number
    week: {day:string; viewers:number; plays:number}[]
    titles: {id:number; title:string; viewers:number}[]
  }
}

export function useAccount() {
  const [user, setUser] = useState<User | null>()
  useEffect(() => {
    const sub = client?.auth.onAuthStateChange((_, session) => setUser(session?.user ?? null))
    return () => sub?.data.subscription.unsubscribe()
  }, [])
  return user
}

export function useLive(trendingOnly = false) {
  const [data,setData] = useState<Live>()
  const [loading,setLoading] = useState(false)
  const [failed,setFailed] = useState(false)
  const [updated,setUpdated] = useState(0)
  const reload = useRef<() => void>(() => {})
  const user = useAccount()
  useEffect(() => {
    setData(undefined)
    setFailed(false)
    if (!client || user === undefined) return
    let active = true
    let busy = false
    const refresh = async () => {
      if (document.hidden || busy) return
      busy = true
      if (!trendingOnly) setLoading(true)
      try {
        const result = await client.rpc('nova_live').abortSignal(AbortSignal.timeout(12000))
        if (!active) return
        if (result.error) throw result.error
        if (trendingOnly) {
          // Catalogue subscribers only care when the ranking actually changes.
          const trending: number[] = result.data?.trending ?? []
          setData(previous => previous?.trending.length === trending.length &&
            trending.every((id,index) => id === previous.trending[index]) ? previous : {trending})
        } else {
          setFailed(false)
          setData(result.data)
          setUpdated(Date.now())
        }
      } catch {
        if (active && !trendingOnly) setFailed(true)
      } finally {
        busy = false
        if (active && !trendingOnly) setLoading(false)
      }
    }
    reload.current = refresh
    void refresh()
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange',refresh)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  }, [user === undefined, user?.id, trendingOnly])
  return {data,refresh:() => reload.current(),loading,failed,updated}
}

let pending = Promise.resolve()
function pulse(device: string | null, movie?: Movie) {
  const viewer = client
  if (!viewer) return pending
  pending = pending.catch(() => {}).then(async () => {
    const {error} = await viewer.rpc('nova_pulse', {
      device, film: movie?.id ?? null, caption: movie?.title ?? null
    })
    if (error) throw error
  })
  return pending
}

export function Presence({ platform, movie }: {platform:'windows'|'android'; movie?:Movie}) {
  const user = useAccount()
  const started = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!movie) started.current = undefined
    else if (started.current !== movie.id && Date.now() - Date.parse(movie.lastWatchedAt || '') < 20000) {
      started.current = movie.id
      goal('watch_start')
    }
  }, [movie?.id,movie?.lastWatchedAt])
  const current = useRef(movie)
  current.current = movie
  const id = user?.id
  useEffect(() => {
    if (!id || !client) return
    function update() {
      if (!id || localStorage.getItem(preference(id)) !== '1') return
      const movie = current.current
      const playing = movie && Date.now() - Date.parse(movie.lastWatchedAt || '') < 40000
      void pulse(document.hidden && !playing ? null : platform, playing ? movie : undefined).catch(() => {})
    }
    update()
    const timer = setInterval(update, 30000)
    window.addEventListener(changed,update)
    document.addEventListener('visibilitychange',update)
    return () => {
      clearInterval(timer)
      window.removeEventListener(changed,update)
      document.removeEventListener('visibilitychange',update)
    }
  }, [id,platform,movie?.id])
  return null
}

export function NovaAccount() {
  const user = useAccount()
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [shareClues,setShareClues] = useState(false)
  useEffect(()=>setShareClues(!!user && localStorage.getItem('nova.share.clues.v2.'+user.id)==='1'),[user?.id])
  const [sharing,setSharing] = useState(false)
  useEffect(() => setSharing(Boolean(user && localStorage.getItem(preference(user.id)) === '1')), [user?.id])
  if (!client) return null
  if (!user) return <GlassButton type="button" className="nova-login-link" onClick={() => window.dispatchEvent(new Event("nova:open-auth"))}>{label("Войти или создать аккаунт","Sign in or create account")}</GlassButton>
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try { await action() }
    catch { setMessage(label('Не удалось подключиться. Повторите позже.', 'Connection failed. Try again later.')) }
    finally { setBusy(false) }
  }
  return <section className="nova-account">
    <div className="account-identity"><strong>{user.email === 'god@admin.nova.invalid' ? 'god' : user.email}</strong><small>{user.app_metadata.nova_admin === true ? label('Администратор','Administrator') : label('Аккаунт NOVA','NOVA account')}</small></div>
      <label className="nova-option"><Switch disabled={busy} checked={sharing} onCheckedChange={enabled => {
        localStorage.setItem(preference(user.id),enabled ? '1' : '0')
        setSharing(enabled)
        if (enabled) window.dispatchEvent(new Event(changed))
        else void run(() => pulse('withdraw'))
      }}/>{label('Учитывать мои просмотры в подборках','Include my views in trends')}</label>
      <p>{label('Администратор видит платформу и текущие просмотры без имён. За последние 7 дней учитывается один просмотр тайтла в день.', 'Admins see platform and current titles without names. Trends count one view per title per day for seven days.')}</p>
      <label className="nova-option"><Switch disabled={busy} checked={shareClues} onCheckedChange={enabled=>{
        void run(async () => {
          if (enabled) {
            const {error} = await client!.rpc('nova_clue_rating',{title_id:0,stars:null})
            if (error) {
              setMessage(label('Общий поиск пока недоступен. Личные подсказки работают на этом устройстве.', 'Shared search is unavailable. Personal suggestions work on this device.'))
              return
            }
          }
          if (!enabled) {
            localStorage.setItem('nova.share.clues.v2.'+user!.id,'0')
            localStorage.removeItem('nova.shared.movies.'+user!.id)
            setShareClues(false)
            const {error}=await client!.rpc('nova_clue_withdraw')
            if(error)setMessage(label('Отправка остановлена. Не удалось удалить старые подсказки на сервере.', 'Sharing stopped. Could not delete previous contributions.'))
            return
          }
          localStorage.setItem('nova.share.clues.v2.'+user!.id,enabled?'1':'0')
          setShareClues(enabled)
        })
      }}/>{label('Улучшать поиск по сюжету','Improve plot search')}</label>
      <p>{label('После 30 секунд просмотра или оценки NOVA связывает с аккаунтом коды сюжета, ID фильма и вашу оценку. Текст запроса не передаётся в общий словарь. При отключении удаляем эти данные.', 'After 30 seconds of watching or a rating, NOVA links plot codes, title ID and rating to your account. No search text goes to the shared index. Turning this off deletes your contributions.')}</p>
      <AccountSecurity client={client} user={user}/>
      <GlassButton className="nova-logout" type="button" disabled={busy} onClick={() => void run(async () => {
        if (sharing) await pulse(null).catch(() => {})
        const {error} = await client.auth.signOut({scope:'local'})
        if (error) throw error
      })}>{label('Выйти','Sign out')}</GlassButton>
    {message && <p role="status">{message}</p>}
  </section>
}

export function byTrend(movies: Movie[], trending: number[] = []) {
  if (!trending.length) return movies
  const rank = new Map(trending.map((id,index) => [id,index]))
  return movies.slice(0,20).sort((a,b) => (rank.get(a.id) ?? trending.length) - (rank.get(b.id) ?? trending.length)).concat(movies.slice(20))
}

export function communityPicks(catalog: Movie[], rated: Movie[], trending: number[]) {
  const choices = new Map(rated.map((movie,index) => [movie.id, {movie, points: 24 - index}]))
  trending.slice(0,12).forEach((id,index) => {
    const existing = choices.get(id)
    const movie = existing?.movie ?? catalog.find(item => item.id === id)
    if (movie) choices.set(id, {movie, points:(existing?.points ?? 0) + 18 - index})
  })
  return [...choices.values()].sort((a,b) => b.points - a.points).map(entry => entry.movie)
}
