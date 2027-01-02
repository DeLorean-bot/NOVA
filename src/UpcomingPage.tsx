import { preferences, type RecommendationVote } from './viewerPreferences'
import { genreKey } from './taste'
import type { Scores } from './ratingProfile'
import { Button as GlassButton } from 'glisse'
import { getLanguage, t } from './i18n'
import { ShelfTitle } from './PosterShelf'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Bell, Check, RotateCw } from './icons'
import { ReleaseList } from './ReleaseList'
import type { Movie, Release, Taste } from './types'
import { allowedSuggestion, tasteModel } from './taste'

import { useConnectionRetry } from './useConnectionRetry'

let calendarCache: { movies: Movie[]; at: number } | undefined
let calendarRequest: Promise<Movie[]> | undefined
async function loadCalendar(force = false) {
  if (!force && calendarCache && Date.now() - calendarCache.at < 15 * 60_000) return calendarCache.movies
  if (!calendarRequest) {
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 14_000) })
    calendarRequest = Promise.race([window.kadr!.upcoming(), timeout]).then(movies => {
      calendarCache = { movies, at: Date.now() }
      return movies
    }).finally(() => { clearTimeout(timer); calendarRequest = undefined })
  }
  return calendarRequest
}

export function UpcomingPage({ scores,votes,items, follow, remove, check, detail, taste, history, favorites, selectedTab, onTabChange, hideNavigation = false }: { scores:Scores; votes:readonly RecommendationVote[]; items: Release[]; follow: (m: Movie) => Promise<unknown>; remove: (id: number) => Promise<unknown>; check: () => Promise<unknown>; detail: (m: Movie) => void; taste:Taste;history:Movie[];favorites:Movie[]; selectedTab?: 'calendar' | 'following'; onTabChange?: (tab: 'calendar' | 'following') => void; hideNavigation?: boolean }) {
  const [localTab, setLocalTab] = useState<'calendar' | 'following'>('calendar')
  const tab = selectedTab ?? localTab, setTab = onTabChange ?? setLocalTab
  const [movies, setMovies] = useState<Movie[]>(() => calendarCache?.movies ?? []), [busy, setBusy] = useState(!calendarCache), [error, setError] = useState('')
  const [actionError,setActionError]=useState('')
  const [saving, setSaving] = useState<number | null>(null)
  const alive=useRef(true)
  const load = async (force = false) => {
    setBusy(true)
    setError('')
    try {
      const result = await loadCalendar(force)
      if (alive.current) setMovies(result)
    } catch {
      if (alive.current) setError(t("Источник календаря не ответил."))
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if ((tab === 'calendar' || !items.length) && (!calendarCache || Date.now() - calendarCache.at >= 15 * 60_000)) void load()
  }, [tab,items.length])
  useConnectionRetry(tab, (tab === 'calendar'||!items.length) && Boolean(error), busy, () => void load(true))
  const available=movies.filter(m=>allowedSuggestion(m,taste,false))
  const model=useMemo(()=>tasteModel(history,favorites,taste,scores),[history,favorites,taste,scores])
  const personal=useMemo(()=>{
    const feedback=preferences(history,taste,scores,votes)
    const liked=new Set(taste.liked.map(m=>m.id))
    return movies.filter(m=>allowedSuggestion(m,taste,false)&&!feedback.rejected.has(m.id))
      .map(movie=>({movie,rank:model.affinity(movie)+feedback.boost(movie,movie.genres.map(genreKey))+(liked.has(movie.id)?30:0)}))
      .filter(row=>row.rank>0).sort((a,b)=>b.rank-a.rank||a.movie.premiereDate!.localeCompare(b.movie.premiereDate!))
      .slice(0,6).map(row=>row.movie)
  },[movies,history,model,taste,scores,votes])
  const en=getLanguage()==='en'
  const followedIds=new Set(items.map(m=>m.id))
  const action=(m:Movie)=>{
    const followed=followedIds.has(m.id)
    const name=followed?t('Не отслеживать «{0}»',m.title):(en?'Notify me · ':'Сообщить о выходе · ')+m.title
    return <button className="shelf-alert" type="button" aria-label={name} title={name}
      aria-pressed={followed} disabled={saving!==null} onClick={async()=>{
        setSaving(m.id)
        setActionError('')
        try { await (followed ? remove(m.id) : follow(m)) }
        catch(e){setActionError((e as Error).message)}
        finally {setSaving(null)}
      }}>
      {saving===m.id?<RotateCw className="spin" size={16}/>:followed?<Check size={16}/>:<Bell size={16}/>}
      {followed?t('Отслеживается'):t('Жду')}
    </button>
  }
  const emptyFollowing=tab==='following'&&!items.length
  const dates=new Intl.DateTimeFormat(getLanguage(),{day:'numeric',month:'long',year:'numeric'})
  const renderShelf=(rows:Movie[],personalized=false)=><div className="poster-shelf">{rows.map(m=>
    <ShelfTitle key={m.id} movie={m} kind="premiere-open" open={detail} action={action(m)}
      caption={<time dateTime={m.premiereDate}>{dates.format(new Date(m.premiereDate+'T12:00:00'))}</time>}
      hint={personalized?reasonText(model.reason(m)):undefined}/>
  )}</div>
  const highlighted=personal.length && available.length>=12 && !emptyFollowing ? personal : []
  const rest=highlighted.length?available.filter(m=>!highlighted.includes(m)):available
  return <section className="upcoming-page" data-state={busy?'loading':error?'error':'ready'}>
    {!hideNavigation&&<div className="section-heading">
      <h1>{t('Скоро выйдет')}</h1>
      <div className="upcoming-tabs">
        <button aria-pressed={tab==='calendar'} onClick={()=>setTab('calendar')}>{t('Премьеры')}</button>
        <button aria-pressed={tab==='following'} onClick={()=>setTab('following')}>{t('Отслеживаю')}</button>
      </div>
    </div>}
    {actionError&&<p role="alert" className="search-error">{actionError}</p>}
    {tab==='following'&&items.length>0?
      <ReleaseList items={items} action={action} check={check} open={detail}/>:
      <div className="premiere-shelves">
        {emptyFollowing&&<header><h2>{en?'What are you waiting for?':'Что хотите посмотреть?'}</h2>
          <p>{en?'Tap the bell on a poster. We’ll notify you when you can watch.':'Нажмите «Жду» на афише. Сообщим, когда можно будет смотреть.'}</p>
        </header>}
        {busy&&!movies.length&&<div className="upcoming-status" role="status"><RotateCw className="spin" size={20}/>{t('Загружаем премьеры')}</div>}
        {error&&<div className="upcoming-status" role="alert">{error}<GlassButton className="quiet-button" onClick={()=>load(true)}>{t('Повторить')}</GlassButton></div>}
        {!busy&&!error&&!available.length&&<p>{t('Пока нет подтверждённых дат')}</p>}
        {highlighted.length>0&&<><h2>{t('Скоро для вас')}</h2>{renderShelf(highlighted,true)}<h2>{en?'More premieres':'Другие премьеры'}</h2></>}
        {renderShelf(emptyFollowing?available.slice(0,6):rest)}
        {available.length>0&&<p>{en?'Worldwide dates from Wikidata may change.':'Даты мировых премьер по данным Wikidata могут измениться.'}</p>}
        {emptyFollowing&&<button type="button" className="quiet-button" onClick={()=>setTab('calendar')}>{t('Все премьеры')}</button>}
      </div>}
  </section>
}

function reasonText(reason: string) {
  const match = /^(.*?) «(.*)»$/u.exec(reason)
  return match ? t(match[1] + ' «{0}»', match[2]) : t(reason)
}
