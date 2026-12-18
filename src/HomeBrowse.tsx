import { useState } from 'react'
import { Bookmark, ChevronRight, Play } from './icons'
import { genreLabel, getLanguage, t } from './i18n'
import { MoviePoster } from './MoviePoster'
import { ResumeLine, resumableMovies, resumeCaption } from './ResumeShelf'
import type { Movie } from './types'
import './home-browse.css'

export const ALL_GENRES = 'Все жанры'

export function HomeGenres({ genres, selected, select }: {
  genres: string[]
  selected: string
  select: (genre: string) => void
}) {
  if (!genres.length && selected === ALL_GENRES) return null
  const options = [ALL_GENRES, ...new Set(genres)]
  if (!options.includes(selected)) options.push(selected)
  return <div className="home-genres" role="group" aria-label={t('Все жанры')}>
    {options.map(genre => <button key={genre} type="button" aria-pressed={selected === genre} onClick={() => select(genre)}>
      {genre === ALL_GENRES ? (getLanguage() === 'en' ? 'All' : 'Все') : genreLabel(genre)}
    </button>)}
  </div>
}

type HomeLibraryProps = {
  favorites: Movie[]
  history: Movie[]
  details: (movie: Movie) => void
  watch: (movie: Movie) => void
  collection: () => void
  recent: () => void
  busy?: number | null
}

export function HomeLibrary({ favorites, history, details, watch, collection, recent, busy }: HomeLibraryProps) {
  const [expanded, setExpanded] = useState(false)
  const series = favorites.filter(movie => movie.type === 'series')
  const watching = resumableMovies(history)
  const favoriteHeading = t('Любимые сериалы')
  const resumeHeading = t('Продолжить просмотр')
  const name = (movie: Movie) => getLanguage() === 'en' && movie.original ? movie.original : movie.title
  return <aside className="home-library" aria-label={t('Мой просмотр')}>
    <section className="home-library-section" aria-label={favoriteHeading}>
      <button type="button" className="home-library-heading" onClick={collection}>
        <Bookmark size={17} aria-hidden="true"/><span>{favoriteHeading}</span><ChevronRight size={15} aria-hidden="true"/>
      </button>
      {series.slice(0, expanded ? 12 : 5).map(movie => <button className="home-library-item" key={movie.id}
        type="button" onClick={() => details(movie)}>
        <span className="home-library-art"><MoviePoster movie={movie} decorative/></span>
        <span className="home-library-text"><strong>{name(movie)}</strong><small>{movie.year || t('Сериал')}</small></span>
      </button>)}
      {series.length > 5 && <button className="home-library-more" type="button" aria-expanded={expanded}
        onClick={() => setExpanded(open => !open)}>{expanded ? t('Свернуть') : t('Показать ещё')}</button>}
    </section>
    <section className="home-library-section" aria-label={resumeHeading}>
      <button type="button" className="home-library-heading" onClick={recent}>
        <Play size={17} aria-hidden="true"/><span>{resumeHeading}</span><ChevronRight size={15} aria-hidden="true"/>
      </button>
      {watching.slice(0, 5).map(movie => <button className="home-library-item" key={movie.id}
        type="button" disabled={busy != null} aria-busy={busy === movie.id} onClick={() => watch(movie)}>
        <span className="home-library-art"><MoviePoster movie={movie} decorative/></span>
        <span className="home-library-text">
          <strong>{name(movie)}</strong><small>{resumeCaption(movie)}</small><ResumeLine movie={movie}/>
        </span>
      </button>)}
    </section>
  </aside>
}
