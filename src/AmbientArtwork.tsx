import { PosterLight } from './PosterLight'
import { SceneLight } from './SceneLight'
import type { Movie, RemoteTab } from './types'

export function AmbientArtwork({ movies, className = '', hold = false, player }: {
  movies: readonly (Pick<Movie, 'cover' | 'poster'> | null | undefined)[]
  className?: string
  hold?: boolean
  player?:RemoteTab
}) {
  const movie = movies.find(item => item?.cover || item?.poster)
  const source = movie?.cover || movie?.poster
  return <div className={`nova-ambient ${className}`} aria-hidden="true">
    <PosterLight hold={hold}/>
    {player && <SceneLight player={player}/>}
    {source && <img hidden className="ambient-seed" key={source} src={source} alt="" decoding="async" onError={event => {
        const image = event.currentTarget
        if (movie?.poster && image.getAttribute('src') !== movie.poster) image.src = movie.poster
        else image.hidden = true
      }}/>}
  </div>
}
