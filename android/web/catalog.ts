import { normalizeMovie } from '../../electron/core.cjs'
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
  const { items, hasMore } = await request('catalog', { type, page: String(page) }, signal)
  if (!Array.isArray(items)) throw new Error('Invalid catalog')
  return { movies: items.flatMap(item => {
    try { return [normalizeMovie(item) as Movie] } catch { return [] }
  }), hasMore: hasMore === true }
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

export async function sources(id: number, signal?: AbortSignal): Promise<Source[]> {
  const { data } = await request('players', { id: String(id) }, signal)
  if (!Array.isArray(data)) throw new Error('Invalid source')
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
  return [...new Map(options.map(source => [source.url, source])).values()].sort((a, b) => Number(a.embedded) - Number(b.embedded))
}
