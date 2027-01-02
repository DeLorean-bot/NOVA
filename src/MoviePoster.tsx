import { whenNear } from './near-viewport'
import { t } from './i18n'
import './catalog-motion.css'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Film } from './icons'
import type { Movie } from './types'

import { imdbArtwork, imdbQuery, matchPoster, posterQueries, posterSources } from './poster-sources'

type Lookup = (movie: Movie, identity: string) => Promise<Movie | undefined>
export const PosterLookup = createContext<Lookup>(async (movie, identity) => {
  if (identity.startsWith('art:')) {
    return window.kadr && imdbArtwork(movie, await window.kadr.imdbPosters(identity.slice(4)))
  }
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
    request: lookup(movie, identity).catch(async () => {
      if (!identity.startsWith('art:')) return undefined
      await new Promise(resolve => setTimeout(resolve, 1200))
      return lookup(movie, identity).catch(() => undefined)
    }),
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

type Props = { movie: Movie; thumbnail?: boolean; lazy?: boolean; className?: string; decorative?: boolean }

function PosterImage({ movie, lazy = true, className, decorative = false, initial, queries, previewWidth }: Props & { previewWidth: number; initial: string[]; queries: string[] }) {
  const [index, setIndex] = useState(0)
  const stopWaiting = useRef<(() => void) | undefined>(undefined)
  const [resolved, setResolved] = useState<(Movie | undefined)[]>([])
  // An ID lookup can supply a previously missing IMDb ID even without a poster.
  const enriched = resolved.find(item => item?.imdbId && imdbQuery(item) === item.imdbId)
  const discovered = !movie.imdbId && enriched?.imdbId ? 'art:' + enriched.imdbId : ''
  const queue = [...queries]
  if (discovered) queue.splice(resolved.indexOf(enriched) + 1, 0, discovered)
  const identity = queue[resolved.length]
  const image = useRef<HTMLImageElement>(null)
  const placeholder = useRef<HTMLSpanElement>(null)
  const lookup = useContext(PosterLookup)
  const sources = Array.from(new Set([...initial, ...resolved.flatMap(item => item ? posterSources(item, previewWidth) : [])]))
  const source = sources[index]
  const active = useRef(source)
  active.current = source
  const pending = !source && Boolean(identity)

  useEffect(() => {
    if (!pending) return
    let cancelled = false
    const request = () => {
      void lookupArtwork(discovered && identity === discovered && enriched ? enriched : movie, identity, lookup).then(art => {
        if (!cancelled) setResolved(list => [...list, art])
      })
    }
    const node = placeholder.current
    if (lazy && node) {
      const stop = whenNear(node, 300, request)
      return () => { cancelled = true; stop() }
    }
    request()
    return () => { cancelled = true }
  }, [identity, lazy, lookup, pending, movie])

  useEffect(() => {
    if (!source || !image.current || image.current.dataset.posterReady === 'true') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const start = () => {
      timer = setTimeout(() => {
        if (active.current === source) setIndex(current => current === index ? current + 1 : current)
      }, 9000)
    }
    const stop = lazy ? whenNear(image.current, 0, start) : undefined
    if (!lazy) start()
    const cancel = () => { stop?.(); clearTimeout(timer) }
    stopWaiting.current = cancel
    return () => { cancel(); stopWaiting.current = undefined }
  }, [index, source, lazy])

  if (!source) return <span ref={placeholder} className="poster-unavailable" aria-hidden={decorative || pending || undefined}>
    <Film size={28}/>{!pending && <span className="poster-caption">{movie.title}</span>}
  </span>

  const next = () => { if (active.current === source) setIndex(current => current === index ? current + 1 : current) }
  const backdrop = source === movie.cover || resolved.some(item => item?.cover === source)
  return <img ref={image} key={source} className={className} src={source} data-poster-ready="false"
    alt={decorative ? '' : t(backdrop ? "Кадр из «{0}»" : "Постер «{0}»", movie.title)}
    loading={lazy ? 'lazy' : 'eager'} decoding="async" onError={next} onLoad={event => {
      const img = event.currentTarget
      if (img.naturalWidth < 40) { next(); return }
      img.style.objectFit = backdrop ? 'cover' : img.naturalWidth / img.naturalHeight > .85 ? 'contain' : ''
      // Readiness belongs to this keyed image. Avoid a React commit for every decoded poster.
      const ready = () => {
        if (image.current !== img) return
        img.dataset.posterReady = 'true'
        stopWaiting.current?.()
      }
      const kp = kinopoiskPoster(source)
      if (!kp) { ready(); return }
      // The Kinopoisk missing-poster PNG is a successful HTTP response.
      if (img.naturalWidth === 208 && img.naturalHeight === 304) { next(); return }
      if (!window.kadr) { ready(); return }
      void window.kadr.posterStatus(kp.id, kp.size).then(result => {
        if (result.missing) next()
        else ready()
      }).catch(ready)
    }}/>
}

export function MoviePoster(props: Props) {
  const { movie } = props
  const previewWidth = props.thumbnail
    ? Math.ceil(window.devicePixelRatio * Math.max(150, (window.innerWidth - 100) / 6))
    : 0
  const initial = posterSources(movie, previewWidth)
  const queries = posterQueries(movie)
  const imdb = imdbQuery(movie)
  if (imdb) queries.unshift('art:' + imdb)
  return <PosterImage key={JSON.stringify([movie.id, movie.year, movie.type, queries, initial])} {...props} previewWidth={previewWidth} initial={initial} queries={queries}/>
}
