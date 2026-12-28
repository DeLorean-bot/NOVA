import { SegmentedControl } from 'glisse'
import { whenNear } from './near-viewport'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Baby, BookOpen, Camera, Castle, Cat, Clapperboard, Compass, Drama, Film,
  Ghost, Guitar, Heart, HeartPulse, Landmark, Laugh, Music, Orbit, Search,
  Shield, Siren, Sparkles, Swords, Timer, Trophy, UsersRound, type LucideIcon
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

export function GenreRail({genres,rated,inline = false,ready = false}: {genres:string[];rated:boolean;inline?:boolean;ready?:boolean}) {
  const [near,setNear] = useState(inline || ready)
  const marker = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!near && marker.current) return whenNear(marker.current, 500, () => setNear(true))
  }, [near])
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
  if (!near && !inline) return <span ref={marker} aria-hidden="true" className="genre-marker"/>
  const names = [...new Set(genres.map(genreKey).filter(Boolean))]
  if (!names.length) return null
  return <button type="button" ref={button} className="genre-rail" data-rated={rated}
    data-inline={inline} aria-expanded={expanded} aria-label={names.map(genreLabel).join(', ')}
    onClick={event => {event.stopPropagation();setExpanded(!expanded)}}
    onBlur={() => setExpanded(false)}
    onKeyDown={event => {
      if (event.key === 'Escape') {event.stopPropagation();setExpanded(false);button.current?.blur()}
    }}>
    {names.map(name => {
      const Icon = symbols[name] ?? Film
      return <span key={name}><Icon size={16} strokeWidth={2} aria-hidden/><span>{genreLabel(name)}</span></span>
    })}
  </button>
}
