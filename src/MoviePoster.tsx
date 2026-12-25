import { t } from './i18n'
import './catalog-motion.css'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Film } from './icons'
import type { Movie } from './types'

import { matchPoster, posterQueries, posterSources } from './poster-sources'

type Lookup = (movie: Movie, identity: string) => Promise<Movie | undefined>
export const PosterLookup = createContext<Lookup>(async (movie, identity) => {
  const movies = identity.startsWith('name:')
    ? await window.kadr?.posterTitle(identity.slice(5))
    : (await window.kadr?.search(identity, 1))?.movies
  return matchPoster(movie, identity, movies ?? [])
})

const lookups = new Map<string, { expires: number; request: Promise<Movie | undefined> }>()

function lookupArtwork(movie: Movie, identity: string, lookup: Lookup) {
  const key = JSON.stringify([movie.type,movie.id,movie.imdbId,movie.year,identity])
  const cached = lookups.get(key)
  if (cached && cached.expires > Date.now()) return cached.request
  const entry = {
    expires: Date.now() + 10 * 60_000,
    request: lookup(movie, identity).catch(() => undefined),
  }
  entry.request.then(value => {
    if (!value) entry.expires = Date.now() + 15_000
  })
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

function PosterImage({ movie, lazy = true, className, decorative = false, initial, queries }: Props & { initial: string[]; queries: string[] }) {
  const [index, setIndex] = useState(0)
  const [readySource, setReadySource] = useState('')
  const [resolved, setResolved] = useState<(Movie | undefined)[]>([])
  const identity = queries[resolved.length]
  const placeholder = useRef<HTMLSpanElement>(null)
  const lookup = useContext(PosterLookup)
  const sources = Array.from(new Set([...initial, ...resolved.flatMap(item => item ? posterSources(item) : [])]))
  const source = sources[index]
  const active = useRef(source)
  active.current = source
  const pending = !source && Boolean(identity)

  useEffect(() => {
    if (!pending) return
    let cancelled = false
    const request = () => {
      void lookupArtwork(movie, identity, lookup).then(art => {
        if (!cancelled) setResolved(list => [...list, art])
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
    <Film size={28}/>{!pending && <span className="poster-caption">{movie.title}</span>}
  </span>

  const next = () => { if (active.current === source) setIndex(current => current === index ? current + 1 : current) }
  const backdrop = source === movie.cover || resolved.some(item => item?.cover === source)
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
  const initial = posterSources(movie)
  const queries = posterQueries(movie)
  return <PosterImage key={JSON.stringify([movie.id, movie.year, movie.type, queries, initial])} {...props} initial={initial} queries={queries}/>
}
