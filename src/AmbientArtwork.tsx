import type { Movie } from './types'

export function AmbientArtwork({ movies, className = '' }: {
  movies: readonly (Pick<Movie, 'cover' | 'poster'> | null | undefined)[]
  className?: string
}) {
  const sources = new Map<string, string>()
  for (const movie of movies) {
    const source = movie?.cover || movie?.poster
    if (source && !sources.has(source)) sources.set(source, movie?.poster || '')
    if (sources.size === 3) break
  }
  return <div className={`nova-ambient ${className}`} aria-hidden="true">
    {sources.size > 0 && <div className="nova-ambient-art">
      {[...sources].map(([source, fallback]) => <img key={source} src={source} alt="" loading="lazy" decoding="async" onError={event => {
        const image = event.currentTarget
        if (fallback && image.getAttribute('src') !== fallback) image.src = fallback
        else image.hidden = true
      }}/>)}
    </div>}
  </div>
}
