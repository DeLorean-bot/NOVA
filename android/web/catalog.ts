import { mergeCatalogMovies, normalizeMovie, VIBIX_ID_BASE, vibixMovie, vibixSource } from '../../electron/core.cjs'
import { createVibixSnapshot } from '../../electron/vibix-snapshot.cjs'
import type { Movie } from '../../src/types'

export type Format = 'films' | 'series'
export type Catalog = { movies: Movie[]; hasMore: boolean }
export type Source = { url: string; embedded: boolean; name: string; translations: Translation[] }
export type Translation = { url: string; embedded: boolean; name: string; quality: string }

export async function request(path: string, params: Record<string, string>, signal?: AbortSignal) {
  const response = await fetch('/mobile-api/' + path + '?' + new URLSearchParams(params), { signal })
  if (!response.ok) throw new Error('Catalog request failed')
  return response.json()
}

export async function catalog(type: Format, page: number, signal?: AbortSignal): Promise<Catalog> {
  const [existing, vibix] = await Promise.allSettled([
    page <= 34 ? request('catalog', { type, page: String(page) }, signal) : Promise.resolve({ items: [], hasMore: false }),
    vibixPage({ type, page: String(page) }, signal),
  ])
  const extra = vibix.status === 'fulfilled' ? vibix.value : null
  if (existing.status === 'rejected' && !extra) throw existing.reason
  const items = existing.status === 'fulfilled' && Array.isArray(existing.value.items) ? existing.value.items : []
  const movies = new Map<number, Movie>()
  for (const item of items) {
    try { const movie = normalizeMovie(item); movies.set(movie.id, movie) } catch { /* Skip invalid items. */ }
  }
  return { movies: await mergeWithVibix([...movies.values()], extra?.movies), hasMore: (existing.status === 'fulfilled' && existing.value.hasMore === true) || Boolean(extra?.nextPage) }
}

const snapshot = createVibixSnapshot(fetch, async type => {
  const response = await fetch('./vibix-catalog/' + type + '.json')
  if (!response.ok) throw new Error('Missing local catalog')
  return response.json()
})
let exclusions: Promise<Set<number>> | undefined
let exclusionsExpire = 0

function catalogExclusions() {
  if (!exclusions || Date.now() >= exclusionsExpire) {
    exclusionsExpire = Date.now() + 300_000
    exclusions = request('catalog-restrictions', {}).then(({ ids }) => new Set<number>(ids)).catch(error => {
      exclusions = undefined
      throw error
    })
  }
  return exclusions
}

export async function mergeWithVibix(primary: Movie[], extra?: Movie[]) {
  if (!extra) return primary
  const linked = primary.length ? await catalogExclusions().then(blocked => snapshot.match(primary, blocked)).catch(() => []) : []
  return mergeCatalogMovies(mergeCatalogMovies(primary, linked), extra)
}

export async function vibixPage(params: Record<string, string>, signal?: AbortSignal) {
  try {
    const data = await catalogExclusions().then(blocked => snapshot(params, blocked)).catch(() => null)
      ?? (params.kp || params.imdb ? null : await request('vibix', params, signal))
    if (!data || signal?.aborted) return null
    const { items, nextPage } = data
    const movies: Movie[] = items.flatMap((item: unknown) => {
      try { return [vibixMovie(item)] } catch { return [] }
    })
    return { movies, nextPage: Number.isSafeInteger(nextPage) && nextPage > Number(params.page) ? nextPage as number : null }
  } catch { return null }
}

type VideoEntry = { iframeUrl?: unknown; hlsUrl?: unknown; mp4Url?: unknown; type?: unknown; name?: unknown; quality?: unknown; translations?: VideoEntry[] }

function playable(entry?: VideoEntry) {
  for (const [value, embedded] of [[entry?.mp4Url, false], [entry?.hlsUrl, false], [entry?.iframeUrl, true]] as const) {
    if (typeof value !== 'string') continue
    try {
      const link = new URL(value)
      if (link.protocol === 'https:' && !link.username && !link.password) {
        return { url: link.href, embedded: embedded && !/\.(?:mp4|webm|m3u8)$/i.test(link.pathname) }
      }
    } catch { /* Try the next format. */ }
  }
}

export async function sources(movie: Pick<Movie, 'id' | 'imdbId' | 'vibixId' | 'type'>, signal?: AbortSignal): Promise<Source[]> {
  const vibix = { ...vibixSource(movie.id, movie.imdbId, movie.vibixId, movie.type), embedded: true }
  if (movie.id >= VIBIX_ID_BASE) return [vibix]
  const response = await request('players', { id: String(movie.id) }, signal).catch(error => {
    if (signal?.aborted || !movie.vibixId) throw error
    return null
  })
  const data = response?.data
  if (!Array.isArray(data)) {
    if (movie.vibixId) return [vibix]
    throw new Error('Invalid source')
  }
  const options = (data as VideoEntry[]).flatMap((entry, index): Source[] => {
    const choices = (Array.isArray(entry?.translations) ? entry.translations : []).flatMap((voice, index): Translation[] => {
      const stream = playable(voice)
      return stream ? [{ ...stream, name: String(voice.name || index + 1).slice(0, 150), quality: String(voice.quality || '').slice(0, 40) }] : []
    })
    const stream = playable(entry) ?? choices[0]
    if (!stream) return []
    const translations = [...new Map(choices.filter(voice => voice.url !== stream.url).map(voice => [voice.url, voice])).values()]
    return [{ ...stream, name: String(entry.type || index + 1).slice(0, 100), translations }]
  })
  const unique = [...new Map(options.map(source => [source.url, source])).values()]
  unique.sort((a, b) => Number(a.embedded) - Number(b.embedded))
  return [...unique, vibix]
}
