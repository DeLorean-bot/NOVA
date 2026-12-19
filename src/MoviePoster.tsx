import { t } from './i18n'
import './catalog-motion.css'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Film } from './icons'
import type { Movie } from './types'

type Artwork = Pick<Movie, 'poster' | 'posterAlternates' | 'cover'>
type Lookup = (movie: Movie, identity: string) => Promise<Artwork | undefined>
const KP_SYNTHETIC_BOUNDARY = 900_000_000_000
const imdbPattern = /^tt\d{7,10}$/

export const PosterLookup = createContext<Lookup>(async (movie, identity) => {
  const result = await window.kadr?.search(identity, 1)
  return result?.movies.find(item => item.type === movie.type &&
    (imdbPattern.test(identity) ? item.imdbId === identity : item.id === movie.id))
})

const lookups = new Map<string, { expires: number; request: Promise<Artwork | undefined> }>()

function lookupArtwork(movie: Movie, identity: string, lookup: Lookup) {
  const key = movie.type + ':' + identity
  const cached = lookups.get(key)
  if (cached && cached.expires > Date.now()) return cached.request
  const entry = {
    expires: Date.now() + 10 * 60_000,
    request: lookup(movie, identity).catch(() => undefined),
  }
  lookups.set(key, entry)
  if (lookups.size > 200) lookups.delete(lookups.keys().next().value!)
  return entry.request
}

function kinopoiskPoster(source: string) {
  try {
    const url = new URL(source)
    if (url.hostname !== 'st.kp.yandex.net') return undefined
    const small = url.pathname.match(/^\/images\/film_iphone\/iphone360_([1-9]\d{0,11})\.jpg$/)
    if (small) return { id: Number(small[1]), size: 'small' as const }
    const large = url.pathname.match(/^\/images\/film_big\/([1-9]\d{0,11})\.jpg$/)
    if (large) return { id: Number(large[1]), size: 'large' as const }
  } catch { /* Invalid legacy URL. */ }
}

type Props = { movie: Movie; lazy?: boolean; className?: string; decorative?: boolean }

function uniqueSources(urls: (string | undefined)[]) {
  return [...new Set(urls.filter((url): url is string => Boolean(url)))]
}

function PosterImage({ movie, lazy = true, className, decorative = false, initial, identity }: Props & { initial: string[]; identity: string }) {
  const [index, setIndex] = useState(0)
  const [readySource, setReadySource] = useState('')
  const [resolved, setResolved] = useState<Artwork | null | undefined>(undefined)
  const placeholder = useRef<HTMLSpanElement>(null)
  const lookup = useContext(PosterLookup)
  const sources = uniqueSources([...initial, resolved?.poster, ...(resolved?.posterAlternates ?? []), resolved?.cover])
  const source = sources[index]
  const active = useRef(source)
  active.current = source
  const pending = !source && Boolean(identity) && resolved === undefined

  useEffect(() => {
    if (!pending) return
    let cancelled = false
    const request = () => {
      void lookupArtwork(movie, identity, lookup).then(art => {
        if (!cancelled) setResolved(art ?? null)
      })
    }
    const node = placeholder.current
    if (lazy && node && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) { observer.disconnect(); request() }
      })
      observer.observe(node)
      return () => { cancelled = true; observer.disconnect() }
    }
    request()
    return () => { cancelled = true }
  }, [identity, lazy, lookup, pending, movie])

  if (!source) return <span ref={placeholder} className="poster-unavailable" aria-hidden={decorative || pending || undefined}>
    <Film size={28}/>{!pending && <span>{t("Афиша недоступна")}</span>}
  </span>

  const next = () => { if (active.current === source) setIndex(current => current === index ? current + 1 : current) }
  const backdrop = source === movie.cover || source === resolved?.cover
  return <img key={source} className={className} src={source} data-poster-ready={readySource === source}
    alt={decorative ? '' : t(backdrop ? "Кадр из «{0}»" : "Постер «{0}»", movie.title)}
    loading={lazy ? 'lazy' : 'eager'} decoding="async" onError={next} onLoad={event => {
      const img = event.currentTarget
      if (img.naturalWidth < 40) { next(); return }
      img.style.objectFit = backdrop ? 'cover' : img.naturalWidth / img.naturalHeight > .85 ? 'contain' : ''
      const ready = () => { if (active.current === source) setReadySource(source) }
      const kp = kinopoiskPoster(source)
      if (!kp || !window.kadr) { ready(); return }
      void window.kadr.posterStatus(kp.id, kp.size).then(result => {
        if (result.missing) next()
        else ready()
      }).catch(ready)
    }}/>
}

export function MoviePoster(props: Props) {
  const { movie } = props
  const hasKinopoisk = Number.isSafeInteger(movie.id) && movie.id > 0 && movie.id < KP_SYNTHETIC_BOUNDARY
  const small = hasKinopoisk ? `https://st.kp.yandex.net/images/film_iphone/iphone360_${movie.id}.jpg` : undefined
  const large = hasKinopoisk ? `https://st.kp.yandex.net/images/film_big/${movie.id}.jpg` : undefined
  const main = movie.poster?.includes('upload.wikimedia.org/') ? [small, movie.poster] : [movie.poster]
  const initial = uniqueSources([...main, ...(movie.posterAlternates ?? []), small, large, movie.cover])
  const hasVibix = Boolean(movie.vibixId) || movie.id >= KP_SYNTHETIC_BOUNDARY
  const identity = hasVibix ? (movie.imdbId && imdbPattern.test(movie.imdbId) ? movie.imdbId : hasKinopoisk ? String(movie.id) : '') : ''
  return <PosterImage key={JSON.stringify([movie.id, identity, initial])} {...props} initial={initial} identity={identity}/>
}
