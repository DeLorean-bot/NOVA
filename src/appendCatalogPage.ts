import type { Movie } from './types'

function posterAlternates(main: Movie, extra: Movie) {
  const poster = main.poster || extra.poster
  return [...new Set([extra.poster, ...(main.posterAlternates ?? []), ...(extra.posterAlternates ?? [])])]
    .filter(url => url && url !== poster).slice(0, 4)
}

// Providers paginate independently, so the same title can reappear on a later page.
export function appendCatalogPage(previous: Movie[], page: Movie[]) {
  const movies = new Map<number, Movie>()
  const imdb = new Map<string, number>()
  for (const movie of [...previous, ...page]) {
    const key = movie.type + ':' + movie.imdbId
    const match = movie.imdbId ? movies.get(imdb.get(key) ?? -1) : undefined
    const old = movies.get(movie.id) ?? (match && (match.id >= 900_000_000_000 || movie.id >= 900_000_000_000) ? match : undefined)
    if (old && old.id !== movie.id) movies.delete(old.id)
    const [main, extra] = old && (movie.id > old.id || (movie.id === old.id && movie.vibixId && !old.vibixId))
      ? [old, movie] : [movie, old]
    const merged = extra ? {
      ...extra, ...main, vibixId: main.vibixId ?? extra.vibixId,
      cover: main.cover || extra.cover, poster: main.poster || extra.poster, posterAlternates: posterAlternates(main, extra),
      description: main.description || extra.description, imdbId: main.imdbId || extra.imdbId,
    } : main
    movies.set(merged.id, merged)
    if (merged.imdbId) imdb.set(merged.type + ':' + merged.imdbId, merged.id)
  }
  return [...movies.values()]
}

// Re-rank page one without dropping already loaded pages or richer provider metadata.
export function refreshCatalogHead(previous: Movie[], fresh: Movie[]) {
  if (!fresh.length) return previous
  const merged = appendCatalogPage(previous, fresh)
  const positions = new Map(fresh.map((movie, index) => [movie.id, index]))
  const rank = (movie: Movie) => positions.get(movie.id) ?? fresh.length
  return merged.sort((a, b) => rank(a) - rank(b))
}
