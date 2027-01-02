import { imdbArtwork, matchPoster } from '../../src/poster-sources'
import { externalTitle, metadataPage } from '../../electron/library-source.cjs'
import { findPlotMovies, plotWords } from '../../electron/plot-lookup.cjs'
import { catalogQuery, getContent, searchMovies } from '../../src/search'
import type { Movie, SearchPhase } from '../../src/types'
import { mergeWithVibix, request, vibixPage } from './catalog'
import { VIBIX_ID_BASE } from '../../electron/core.cjs'

function getMetadata(params: Record<string, string>, page: number, signal: AbortSignal) {
  return request('metadata', { ...params, page: String(page) }, signal).then(result => metadataPage(result, page))
}

async function lookupId(params: Record<string, string>, signal: AbortSignal) {
  const [primary, extra] = await Promise.allSettled([
    Number(params.kp) >= VIBIX_ID_BASE ? { movies: [] } : getMetadata(params, 1, signal),
    vibixPage({ ...params, page: '1' }, signal),
  ])
  const other = extra.status === 'fulfilled' ? extra.value : null
  if (primary.status === 'rejected' && !other?.movies.length) throw primary.reason
  return { movies: await mergeWithVibix(primary.status === 'fulfilled' ? primary.value.movies : [], other?.movies) }
}

export async function movieDetails(id: number, signal: AbortSignal) {
  const { movies } = await lookupId({ kp: String(id) }, signal)
  return movies.find(movie => movie.id === id)
}

export async function lookupPosterMetadata(movie: Movie, identity: string) {
  const signal = AbortSignal.timeout(7000)
  if (identity.startsWith('art:')) {
    return imdbArtwork(movie, await request('imdb-posters', { query: identity.slice(4) }, signal))
  }
  const result = identity.startsWith('name:')
    ? await getMetadata({ name: identity.slice(5) }, 1, signal)
    : await lookupId(identity.startsWith('tt') ? { imdb: identity } : { kp: identity }, signal)
  return matchPoster(movie, identity, result.movies)
}

const titleKey = (text?: string) => (text || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '')

export async function findMovies(text: string, page: number, signal: AbortSignal,
  showTitles: (movies: Movie[]) => void, report: (phase: SearchPhase) => void) {
  text=catalogQuery(text)
  const content = getContent(text)
  const external = externalTitle(text)
  const kp = content?.id ?? (/^[1-9]\d{0,11}$/.test(text) ? Number(text) : undefined)
  if (kp) return { movies: [await movieDetails(kp, signal)].filter((movie): movie is Movie => !!movie), nextPage: null }
  if (external) {
    const result = external.imdb ? await lookupId({ imdb: external.imdb }, signal) : await getMetadata({ tmdb: external.tmdb! }, 1, signal)
    return { movies: result.movies.filter(movie => !external.type || movie.type === external.type), nextPage: null }
  }
  const empty = { movies: [] as Movie[], nextPage: null }
  if (/^https?:\/\//i.test(text)) return empty
  const [legacy, extra] = text.length <= 250 ? await Promise.allSettled([
    getMetadata({ name: text }, page, signal), vibixPage({ name: text, page: String(page) }, signal),
  ]) : []
  const vibix = extra?.status === 'fulfilled' ? extra.value : null
  if (legacy?.status === 'rejected' && !vibix) throw legacy.reason
  const original = legacy?.status === 'fulfilled' ? legacy.value : empty
  const titles = { movies: await mergeWithVibix(original.movies, vibix?.movies), nextPage: original.nextPage || vibix?.nextPage || null }
  if (page > 1) return titles
  showTitles(titles.movies)
  const words = plotWords(text)
  if (titles.movies.some(movie => [movie.title, movie.original].some(name => titleKey(name) === titleKey(text)))) return titles
  if (words.length===1 && /\p{L}/u.test(words[0])) {
    titles.movies = titles.movies.map(movie=>({...movie,nameCandidate:true}))
  }
  showTitles(titles.movies)
  if (!words.length || (words.length===1 && !/\p{L}/u.test(words[0]))) return titles
  if (titles.movies.length && words.length > 1 && words.length < 4) return titles
  if (!titles.movies.length && page===1 && /^[\p{L}]{7,40}$/u.test(text)) {
    const abbreviated = await getMetadata({ name: text.slice(0,-2) },1,signal).catch(()=>empty)
    titles.movies = searchMovies(abbreviated.movies,text)
    if (titles.movies.length) showTitles(titles.movies)
  }

  const described = await findPlotMovies(text, async address => {
    const url = new URL(address)
    const ids = url.searchParams.get('ids')
    const body = await request('plot', ids ? { ids } : {
      language: url.hostname === 'ru.wikipedia.org' ? 'ru' : 'en',
      text: url.searchParams.get('gsrsearch') || '',
    }, signal)
    if (body.error) throw new Error('Plot search failed')
    return body
  }, async candidate => {
    const movie = candidate.id ? await movieDetails(candidate.id, signal).catch(() => undefined) : undefined
    if (movie) return movie
    for (const [kind, value] of [['imdb', candidate.imdb], ['tmdb', candidate.tmdb]] as const) {
      if (!value) continue
      const { movies } = await getMetadata({ [kind]: value }, 1, signal).catch(() => ({ movies: [] }))
      const match = movies.find(item => (!candidate.type || item.type === candidate.type) &&
        (kind === 'imdb' ? item.imdbId === value : item.tmdbId === value))
      if (match) return match
    }
    if (!candidate.title || !candidate.year) return
    const { movies } = await getMetadata({ name: candidate.title.slice(0, 250) }, 1, signal)
    return movies.find(item => item.year === candidate.year && (!candidate.type || candidate.type === item.type) &&
      [item.title, item.original].some(name => titleKey(name) === titleKey(candidate.title)))
  }, report).catch(error => {
    if (titles.movies.length) return []
    throw error
  })
  return { movies: [...new Map([...titles.movies, ...described].map(movie => [movie.id, movie])).values()], nextPage: titles.nextPage }
}
