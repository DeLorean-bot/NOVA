import { useLayoutEffect, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, Play, X } from 'lucide-react'
import { genreLabel, getLanguage, t } from './i18n'
import { MoviePoster } from './MoviePoster'
import { ResumeLine, resumableMovies, resumeCaption, remainingCaption } from './ResumeShelf'
import { useReducedMotion } from './kit/reduced-motion'
import type { Movie, SavedPlaybackChoice } from './types'
import './home-browse.css'

export const ALL_GENRES = 'Все жанры'

export function HomeGenres({ genres, selected, select, arrows = false }: {
  genres: string[]
  selected: string
  select: (genre: string) => void
  arrows?: boolean
}) {
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ previous: false, next: false })
  const reduced = useReducedMotion()
  const options = [ALL_GENRES, ...new Set(genres)]
  if (!options.includes(selected)) options.push(selected)

  function measure() {
    const node = track.current
    if (!node) return
    const previous = node.scrollLeft > 2
    const next = node.scrollWidth - node.clientWidth - node.scrollLeft > 2
    setEdges(old => old.previous === previous && old.next === next ? old : { previous, next })
  }

  useLayoutEffect(() => {
    const node = track.current
    if (!arrows || !node) return
    const resize = new ResizeObserver(measure)
    resize.observe(node)
    if (node.firstElementChild) resize.observe(node.firstElementChild)
    measure()
    return () => resize.disconnect()
  }, [arrows])

  function scroll(direction: number) {
    const node = track.current
    if (node) node.scrollBy({ left: direction * node.clientWidth * .75, behavior: reduced ? 'instant' : 'smooth' })
  }

  return <div className="home-genres" role="group" aria-label={t('Все жанры')}
    data-back={arrows && edges.previous} data-forward={arrows && edges.next}>
    <div className="home-genre-track" ref={track} onScroll={arrows ? measure : undefined}>
      <div className="home-genre-items">
        {options.map(genre => <button key={genre} type="button" aria-pressed={selected === genre} onClick={() => select(genre)}>
          {genre === ALL_GENRES ? (getLanguage() === 'en' ? 'All' : 'Все') : genreLabel(genre)}
        </button>)}
      </div>
    </div>
    {arrows && edges.previous && <button className="home-genre-arrow" data-backwards type="button"
      aria-label={t('Предыдущие жанры')} onClick={() => scroll(-1)}><ChevronLeft size={17} aria-hidden="true"/></button>}
    {arrows && edges.next && <button className="home-genre-arrow" type="button"
      aria-label={t('Следующие жанры')} onClick={() => scroll(1)}><ChevronRight size={17} aria-hidden="true"/></button>}
  </div>
}

type HomeLibraryProps = {
  id?: string
  choices?: SavedPlaybackChoice[]
  favorites: Movie[]
  history: Movie[]
  details: (movie: Movie) => void
  watch: (movie: Movie) => void
  collection: () => void
  recent: () => void
  busy?: number | null
}

export function HomeLibrary({ id, choices, favorites, history, details, watch, collection, recent, busy }: HomeLibraryProps) {
  const [expanded, setExpanded] = useState(false)
  const series = favorites.filter(movie => movie.type === 'series')
  const watching = resumableMovies(history)
  const favoriteHeading = t('Любимые сериалы')
  const tracks = new Map(choices?.map(choice=>[choice.id, choice]))
  const resumeHeading = t('Продолжить просмотр')
  const name = (movie: Movie) => getLanguage() === 'en' && movie.original ? movie.original : movie.title
  return <aside id={id} className="home-library" aria-label={t('Мой просмотр')}>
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
      <button type="button" className="home-library-heading" aria-label={resumeHeading} onClick={recent}>
        <Play size={16} aria-hidden="true"/><span>{t('Продолжить')}</span><ChevronRight size={15} aria-hidden="true"/>
      </button>
      {watching.slice(0, 5).map(movie => {
        const saved = tracks.get(movie.id)
        const voice = movie.resumeVoice || saved?.voiceLabel || saved?.voice
        const quality = movie.resumeQuality || saved?.qualityLabel || saved?.quality
        const episode = movie.resumeEpisode
        const progress = remainingCaption(movie)
        const badge = episode && episode.season + '×' + String(episode.episode).padStart(2, '0')
        const timing = progress || resumeCaption(movie)
        return <button className="home-library-item home-resume-item" key={movie.id}
          type="button" disabled={busy != null} aria-busy={busy === movie.id} onClick={() => watch(movie)}>
          <span className="home-library-art"><MoviePoster movie={movie} decorative/>
            {badge && <small className="home-episode-badge" aria-label={t('Сезон {0} · Серия {1}', episode!.season, episode!.episode)}>{badge}</small>}
          </span>
          <span className="home-library-text">
            <strong>{name(movie)}</strong><small>{timing}</small>
            {(voice || quality) && <small className="home-resume-track">{[voice, quality].filter(Boolean).join(' · ')}</small>}
            <ResumeLine movie={movie}/>
          </span>
        </button>
      })}
    </section>
  </aside>
}

export function HomeLibrarySheet({ close, ...library }: HomeLibraryProps & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return <dialog id="home-library-sheet" ref={dialog} className="home-library-sheet" aria-labelledby="home-library-sheet-title"
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="home-sheet-inner">
      <header><h2 id="home-library-sheet-title">{t('Мой просмотр')}</h2>
        <button type="button" className="round" aria-label={t('Закрыть')} onClick={close}><X size={20}/></button>
      </header>
      <HomeLibrary {...library}/>
    </div>
  </dialog>
}