import { PosterLight } from './PosterLight'
import type { Movie } from './types'

export function AmbientArtwork({ movies, className = '' }: {
  movies: readonly (Pick<Movie, 'cover' | 'poster'> | null | undefined)[]
  className?: string
}) {
  const movie = movies.find(item => item?.cover || item?.poster)
  const source = movie?.cover || movie?.poster
  return <div className={`nova-ambient ${className}`} aria-hidden="true">
    <PosterLight/>
    {source && <img hidden className="ambient-seed" key={source} src={source} alt="" decoding="async" onError={event => {
        const image = event.currentTarget
        if (movie?.poster && image.getAttribute('src') !== movie.poster) image.src = movie.poster
        else image.hidden = true
      }}/>}
  </div>
}
