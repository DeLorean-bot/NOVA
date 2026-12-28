import type { Movie } from './types'

/** History comes first so duplicate bookmarks keep their playback position. */
export function quickAccess(groups: readonly Movie[][], excluded: ReadonlySet<number>, limit = 6) {
  const items = new Map<number, Movie>()
  for (const group of groups) {
    for (const movie of group) {
      if (items.has(movie.id) || excluded.has(movie.id)) continue
      items.set(movie.id, movie)
      if (items.size >= limit) return Array.from(items.values())
    }
  }
  return Array.from(items.values())
}
