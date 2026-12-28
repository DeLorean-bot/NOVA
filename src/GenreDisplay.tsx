import { SegmentedControl } from 'glisse'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Baby, BookOpen, Camera, Castle, Cat, Clapperboard, Compass, Drama, Film,
  Ghost, Guitar, Heart, HeartPulse, Landmark, Laugh, Music, Orbit, Search,
  Star, Shield, Siren, Sparkles, Swords, Timer, Trophy, UsersRound, type LucideIcon
} from 'lucide-react'
import { genreKey } from './taste'
import { genreLabel, getLanguage } from './i18n'
import './genre-display.css'

const symbols: Record<string, LucideIcon> = {
  аниме: Sparkles, биография: BookOpen, боевик: Swords, вестерн: Guitar,
  военный: Shield, детектив: Search, детский: Baby, документальный: Camera,
  драма: Drama, история: Landmark, комедия: Laugh, короткометражка: Timer,
  криминал: Siren, мелодрама: Heart, музыка: Music, мультфильм: Cat,
  мюзикл: Clapperboard, приключения: Compass, семейный: UsersRound,
  спорт: Trophy, триллер: HeartPulse, ужасы: Ghost, фантастика: Orbit, фэнтези: Castle,
}
const key = 'nova.genre-display'
const event = 'nova:genre-display'
const listeners = new Set<() => void>()
let enabled: boolean | undefined
function refresh() {
  enabled = localStorage.getItem(key) === 'icons'
  listeners.forEach(update => update())
}
function subscribe(update: () => void) {
  if (!listeners.size) window.addEventListener(event, refresh)
  listeners.add(update)
  return () => {
    listeners.delete(update)
    if (!listeners.size) {
      window.removeEventListener(event, refresh)
      enabled = undefined
    }
  }
}
function iconsEnabled() { return enabled ??= localStorage.getItem(key) === 'icons' }
export function useGenreIcons() {
  return useSyncExternalStore(subscribe,iconsEnabled)
}

export function GenreSetting({mobile = false}) {
  const icons = useGenreIcons()
  const english = getLanguage() === 'en'
  const title = english ? 'Genres on posters' : 'Жанры на карточках'
  return <div className={mobile ? 'account-setting genre-setting' : 'setting-row genre-setting'}>
    <span>{title}</span>
    <SegmentedControl className="nova-genres" aria-label={title} value={icons ? 'icons' : 'text'}
      items={[{value:'text', label:english ? 'Text' : 'Текст'}, {value:'icons',label:english ? 'Icons' : 'Иконки'}]}
      onValueChange={value => {
        localStorage.setItem(key,value)
        window.dispatchEvent(new Event(event))
      }}/>
  </div>
}

export function CardFacts({rating,community,genres,icons,inline=false}: {
  rating?:number|null; community?:{average:number;count:number}; genres:string[]; icons:boolean; inline?:boolean
}) {
  const score = community?.average ?? rating
  const en = getLanguage() === 'en'
  const origin = community ? 'NOVA · ' + community.count + (en ? ' ratings' : ' оценок') : (en ? 'Kinopoisk' : 'Кинопоиск')
  const names = icons ? [...new Set(genres.filter(Boolean))] : []
  const [expanded,setExpanded] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!expanded) return
    const dismiss = (event: PointerEvent) => {
      if (!button.current?.contains(event.target as Node)) setExpanded(false)
    }
    document.addEventListener('pointerdown',dismiss)
    return () => document.removeEventListener('pointerdown',dismiss)
  },[expanded])
  if (!score && !names.length) return null
  const description = [score ? origin + ' · ' + score.toFixed(1) : '',names.map(genreLabel).join(', ')].filter(Boolean).join('. ')
  const badge = <>
    {!!score && <span className="card-score"><Star aria-hidden size={12} strokeWidth={1.6} fill="currentColor"/>{score.toFixed(1)}</span>}
    {names.length > 0 && <span className="genre-symbols">{names.slice(0,2).map(name => {
      const Icon = symbols[genreKey(name)] ?? Film
      return <Icon key={name} size={14} strokeWidth={1.8} aria-hidden/>
    })}</span>}
  </>
  return <div className="card-facts" data-inline={inline}>
    {names.length ? <button type="button" ref={button} className="card-badge" aria-expanded={expanded}
      aria-label={description} onClick={event => {event.stopPropagation();setExpanded(!expanded)}}
      onBlur={() => setExpanded(false)}
      onKeyDown={event => {
        if (event.key === 'Escape') {event.stopPropagation();setExpanded(false);button.current?.blur()}
      }}>{badge}</button> : <span className="card-badge" title={description}>{badge}</span>}
    {names.length > 0 && <span className="genre-caption" aria-hidden>
      {!!score && <span>{origin}</span>}
      {names.map(genreLabel).join(' · ')}
    </span>}
  </div>
}
