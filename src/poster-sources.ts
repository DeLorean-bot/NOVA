import type { Movie } from './types'

const validImdb = /^tt\d{7,10}$/
const realId = (id: number) => Number.isSafeInteger(id) && id > 0 && id < 900_000_000_000
const normalize = (s?: string) => s?.toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]/gu,'')
const titles = (m: Movie) => [m.title,m.original].map(normalize).filter(Boolean)

export function posterQueries(movie: Movie) {
  const keys: string[] = []
  if (validImdb.test(movie.imdbId || '')) keys.push(movie.imdbId!)
  if (realId(movie.id)) keys.push(String(movie.id))
  if (movie.year) {
    for (const title of [movie.original,movie.title]) {
      if (title && normalize(title) && !/^(?:Vibix |Фильм |Кинопоиск · )?\d+$|^https?:/i.test(title))
        keys.push('name:' + title)
    }
  }
  return [...new Set(keys)]
}

export function matchPoster(movie: Movie, key: string, results: Movie[]) {
  const matches = results.filter(item => {
    if (item.type !== movie.type) return false
    if (movie.imdbId && item.imdbId && movie.imdbId !== item.imdbId) return false
    if (realId(movie.id) && realId(item.id) && movie.id !== item.id) return false
    if (!key.startsWith('name:')) return validImdb.test(key) ? item.imdbId === key : item.id === movie.id
    return !!movie.year && item.year === movie.year && titles(item).includes(normalize(key.slice(5)))
  })
  return matches.length === 1 ? matches[0] : undefined
}

export function posterSources(movie: Movie) {
  const sources = new Set<string>()
  const add = (url?: string) => { if (url) sources.add(url) }
  const kp = realId(movie.id)
  const small = kp ? 'https://st.kp.yandex.net/images/film_iphone/iphone360_'+movie.id+'.jpg' : ''
  if (movie.poster?.includes('upload.wikimedia.org/')) add(small)
  for (const src of [movie.poster,...(movie.posterAlternates ?? [])]) {
    if (!src) continue
    add(src)
    const yandex = src.match(/^https:\/\/[a-z0-9-]+\.svc\.cdn\.yandex\.net(\/get-(?:kinopoisk-image|ott)\/[\w/-]+)$/i)
    if (yandex) add('https://avatars.mds.yandex.net'+yandex[1])
    if (/^https:\/\/avatars\.mds\.yandex\.net\/get-(?:kinopoisk-image|ott)\/[\w/-]+\/300x450$/.test(src))
      add(src.replace(/300x450$/, 'orig'))
  }
  add(small)
  if (kp) add('https://st.kp.yandex.net/images/film_big/'+movie.id+'.jpg')
  add(movie.cover)
  return Array.from(sources)
}
