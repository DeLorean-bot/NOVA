import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Bookmark, CalendarDays, ChevronLeft, ChevronRight, History, Play, Star, X } from 'lucide-react'
import { genreLabel, getLanguage, t } from './i18n'
import { MoviePoster } from './MoviePoster'
import { ResumeLine, resumableMovies, resumeCaption, remainingCaption } from './ResumeShelf'
import { useReducedMotion } from './kit/reduced-motion'
import type { Movie, SavedPlaybackChoice } from './types'
import './home-browse.css'

export const ALL_GENRES = 'Все жанры'

export function HomeGenres({ genres, selected, select, arrows = false, leading, formats }: {
  genres: string[]
  selected: string
  select: (genre: string) => void
  arrows?: boolean
  leading?: ReactNode
  formats?: ReactNode
}) {
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ previous: false, next: false })
  const reduced = useReducedMotion()
  const options = [ALL_GENRES, ...new Set(genres)]
  if (selected && !options.includes(selected)) options.push(selected)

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
        {leading}
        {options.map(genre => <Fragment key={genre}><button type="button" aria-pressed={selected === genre} onClick={() => select(genre)}>
          {genre === ALL_GENRES ? (getLanguage() === 'en' ? 'All' : 'Все') : genreLabel(genre)}
        </button>{genre === ALL_GENRES && formats}</Fragment>)}
      </div>
    </div>
    {arrows && edges.previous && <button className="home-genre-arrow" data-backwards type="button"
      aria-label={t('Предыдущие жанры')} onClick={() => scroll(-1)}><ChevronLeft size={17} aria-hidden="true"/></button>}
    {arrows && edges.next && <button className="home-genre-arrow" type="button"
      aria-label={t('Следующие жанры')} onClick={() => scroll(1)}><ChevronRight size={17} aria-hidden="true"/></button>}
  </div>
}

type LibraryActions = {
  collection: () => void
  recent: () => void
  resume: () => void
  releases?: () => void
  ratings: () => void
}

type HomeLibraryProps = LibraryActions & {
  id?: string
  favorites: Movie[]
  details: (movie: Movie) => void
}

const title = (movie: Movie) => getLanguage() === 'en' && movie.original ? movie.original : movie.title

export function HomeLibrary({ id, favorites, details, collection, recent, resume, releases, ratings }: HomeLibraryProps) {
  const [expanded, setExpanded] = useState(false)
  const series = favorites.filter(movie => movie.type === 'series')
  const favoriteHeading = t('Любимые сериалы')
  const links = [
    { label: 'Продолжить просмотр', icon: Play, action: resume },
    { label: 'Моя коллекция', icon: Bookmark, action: collection },
    ...(releases ? [{ label: 'Премьеры', icon: CalendarDays, action: releases }] : []),
    { label: 'Мои оценки', icon: Star, action: ratings },
    { label: 'История просмотров', icon: History, action: recent },
  ]
  return <aside id={id} className="home-library" aria-label={t('Мой просмотр')}>
    <nav className="home-library-section home-quick-links" aria-label={t('Мой просмотр')}>
      {links.map(({label, icon: Icon, action}) => <button key={label} type="button" className="home-library-heading" onClick={action}>
        <Icon size={16} aria-hidden="true"/><span>{t(label)}</span>
      </button>)}
    </nav>
    {series.length > 0 && <section className="home-library-section" aria-label={favoriteHeading}>
      <h3>{favoriteHeading}</h3>
      {series.slice(0, expanded ? series.length : 5).map(movie => <button className="home-library-item" key={movie.id}
        type="button" onClick={() => details(movie)}>
        <span className="home-library-art"><MoviePoster movie={movie} decorative/></span>
        <span className="home-library-text">{title(movie)}</span>
      </button>)}
      {series.length > 5 && <button className="home-library-more" type="button" aria-expanded={expanded}
        onClick={() => setExpanded(open => !open)}>{expanded ? t('Свернуть') : t('Показать ещё')}</button>}
    </section>}
  </aside>
}

export function HomeResumeShelf({ history, choices, watch, more, busy }: {
  history: Movie[]
  choices?: SavedPlaybackChoice[]
  watch: (movie: Movie) => void
  more: () => void
  busy?: number | null
}) {
  const track = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const watching = resumableMovies(history)
  if (!watching.length) return null
  const tracks = new Map(choices?.map(choice => [choice.id, choice]))
  const heading = t('Продолжить просмотр')
  return <section className="home-resume-shelf" id="home-resume" aria-labelledby="home-resume-title" tabIndex={-1}>
    <div className="home-resume-heading">
      <h2 id="home-resume-title"><button type="button" onClick={more}>{heading}<ChevronRight size={17} aria-hidden="true"/></button></h2>
      {watching.length > 3 && <div className="home-resume-directions">
        {[-1, 1].map(direction => <button key={direction} type="button" aria-label={t(direction < 0 ? 'Прокрутить влево' : 'Прокрутить вправо')}
          onClick={()=>track.current?.scrollBy({left: direction * track.current.clientWidth * .85,behavior: reduced ? 'instant' : 'smooth'})}>
          {direction < 0 ? <ChevronLeft size={15}/> : <ChevronRight size={15}/>}
        </button>)}
      </div>}
    </div>
    <div className="home-resume-track-list" ref={track}>
      {watching.slice(0, 10).map(movie => {
        const saved = tracks.get(movie.id)
        const savedVoice = movie.resumeVoice || saved?.voiceLabel || saved?.voice
        const voice = savedVoice?.toLowerCase() === 'профессиональный (дублированный)' ? t('Дубляж') : savedVoice
        const quality = movie.resumeQuality || saved?.qualityLabel || saved?.quality
        const episode = movie.resumeEpisode
        const progress = remainingCaption(movie)
        const episodeLabel = episode ? t('Сезон {0} · Серия {1}', episode.season, episode.episode) : ''
        const episodeShort = episode ? episode.season + '×' + String(episode.episode).padStart(2, '0') : ''
        return <button className="home-resume-card" key={movie.id} type="button" disabled={busy != null}
          aria-busy={busy === movie.id} onClick={() => watch(movie)}>
          <span className="home-resume-cover"><MoviePoster movie={movie} decorative/>{quality && <small className="home-resume-quality">{quality}</small>}</span>
          <span className="home-resume-copy">
            <strong>{title(movie)}</strong>
            {(episodeShort || voice) && <small aria-label={[episodeLabel, voice].filter(Boolean).join(' · ')}>{[episodeShort, voice].filter(Boolean).join(' · ')}</small>}
            <ResumeLine movie={movie}/>
            <small>{progress || (!episode ? resumeCaption(movie) : '')}</small>
          </span>
          <span className="home-resume-play"><Play size={14} fill="currentColor" aria-hidden="true"/></span>
        </button>
      })}
    </div>
  </section>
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