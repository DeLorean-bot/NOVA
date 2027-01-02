import { Button as GlassButton } from 'glisse'
import { Fragment, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, Bookmark, ChevronDown, ChevronLeft, ChevronRight, Play, X, type LucideIcon } from 'lucide-react'
import { genreLabel, getLanguage, t } from './i18n'
import { MoviePoster } from './MoviePoster'
import { ResumeLine, useContinue, resumeCaption, remainingCaption } from './ResumeShelf'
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
    if (!node) return
    const resize = new ResizeObserver(measure)
    resize.observe(node)
    if (node.firstElementChild) resize.observe(node.firstElementChild)
    measure()
    return () => resize.disconnect()
  }, [])

  function scroll(direction: number) {
    const node = track.current
    if (node) node.scrollBy({ left: direction * node.clientWidth * .75, behavior: reduced ? 'instant' : 'smooth' })
  }

  function revealGenre(button: HTMLButtonElement, instant = false) {
    const node = track.current
    if (!node) return
    const bounds = node.getBoundingClientRect()
    const item = button.getBoundingClientRect()
    const padding = getComputedStyle(node)
    const start = bounds.left + parseFloat(padding.scrollPaddingLeft || '0')
    const end = bounds.right - parseFloat(padding.scrollPaddingRight || '0')
    const left = item.left < start ? item.left - start - 8 : item.right > end ? item.right - end + 8 : 0
    if (left) node.scrollBy({ left, behavior: instant || reduced ? 'instant' : 'smooth' })
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
    const index = buttons.findIndex(button => button === event.target)
    if (index < 0) return
    event.preventDefault()
    const offset = event.key === 'ArrowRight' ? 1 : -1
    const i = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : Math.max(0, Math.min(buttons.length - 1, index + offset))
    buttons[i].focus({ preventScroll: true })
    revealGenre(buttons[i], true)
  }

  return <div className="home-genres" role="group" aria-label={t('Все жанры')}
    data-previous={edges.previous} data-next={edges.next}>
    <div className="home-genre-track" ref={track} onScroll={measure} onKeyDown={moveFocus}
      onClick={event => {
        const button = (event.target as Element).closest('button')
        if (button) revealGenre(button)
      }}>
      <div className="home-genre-items">
        {leading}
        {options.map(genre => <Fragment key={genre}><button type="button" aria-pressed={selected === genre} onClick={() => select(genre)}>
          {genre === ALL_GENRES ? (getLanguage() === 'en' ? 'All' : 'Все') : genreLabel(genre)}
        </button>{genre === ALL_GENRES && formats}</Fragment>)}
      </div>
    </div>
    {arrows && <>
      <GlassButton className="home-genre-arrow" data-backwards type="button" aria-disabled={!edges.previous}
        tabIndex={edges.previous ? 0 : -1} aria-label={t('Предыдущие жанры')} onClick={edges.previous ? () => scroll(-1) : undefined}>
        <ChevronLeft size={17} aria-hidden="true"/>
      </GlassButton>
      <GlassButton className="home-genre-arrow" type="button" aria-disabled={!edges.next}
        tabIndex={edges.next ? 0 : -1} aria-label={t('Следующие жанры')} onClick={edges.next ? () => scroll(1) : undefined}>
        <ChevronRight size={17} aria-hidden="true"/>
      </GlassButton>
    </>}
  </div>
}

type ResumeProps = {
  history: Movie[]
  choices?: SavedPlaybackChoice[]
  watch: (movie: Movie) => void
  busy?: number | null
}

type HomeLibraryProps = ResumeProps & {
  reminder?: ReactNode
  id?: string
  compact?: boolean
  expand?: () => void
  favorites: Movie[]
  details: (movie: Movie) => void
}

const title = (movie: Movie) => getLanguage() === 'en' && movie.original ? movie.original : movie.title

function resumeInfo(movie: Movie, saved?: SavedPlaybackChoice) {
  const quality = movie.resumeQuality || saved?.qualityLabel || saved?.quality
  const episode = movie.resumeEpisode
  return {
    quality,
    progress: remainingCaption(movie) || (!episode ? resumeCaption(movie) : ''),
    episodeLabel: episode ? t('Сезон {0} · Серия {1}', episode.season, episode.episode) : '',
    episodeShort: episode ? episode.season + '×' + String(episode.episode).padStart(2, '0') : '',
  }
}

function LibraryGroup({ hasItems, label, icon: Icon, compact, expand, children }: {
  hasItems: boolean; label: string; icon: LucideIcon; compact: boolean; expand?: () => void; children: ReactNode
}) {
  const panel = useId()
  const [open, setOpen] = useState<boolean | null>(null)
  const expanded = (open ?? hasItems) && !compact
  const heading = useRef<HTMLButtonElement>(null)
  const reveal = useRef(false)
  useLayoutEffect(() => {
    if (!expanded || !reveal.current || !heading.current) return
    reveal.current = false
    const button = heading.current
    const rail = button.closest('aside')
    if (!rail) return
    // Wait for earlier groups to settle before revealing a shortcut below the fold.
    const transitions = rail.getAnimations({ subtree: true })
      .filter(animation => animation instanceof CSSTransition && animation.transitionProperty === 'grid-template-rows')
    let cancelled = false
    void Promise.allSettled(transitions.map(animation => animation.finished)).then(() => {
      if (cancelled) return
      const offset = button.getBoundingClientRect().top - rail.getBoundingClientRect().top
      if (offset > rail.clientHeight - 100) rail.scrollTop += offset - 6
    })
    return () => { cancelled = true }
  }, [expanded])
  return <section className="home-library-section" aria-label={label} data-open={expanded}>
    <h3><button ref={heading} type="button" className="home-library-heading" aria-label={label} title={compact ? label : undefined}
      aria-expanded={expanded} aria-controls={panel} onClick={() => {
        if (compact) { reveal.current = true; setOpen(true); expand?.() }
        else setOpen(previous => !(previous ?? hasItems))
      }}>
      <Icon aria-hidden="true" size={20}/>
      <span>{label}</span>
      <ChevronDown className="home-library-chevron" aria-hidden="true" size={17}/>
    </button></h3>
    <div className="home-library-expand" id={panel} inert={!expanded} aria-hidden={!expanded}>
      <div className="home-library-items">{children}</div>
    </div>
  </section>
}

function LibraryList({ movies, render }: { movies: Movie[]; render: (movie: Movie) => ReactNode }) {
  const [all, setAll] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const panel = useId()
  return <>
    {movies.slice(0, 5).map(render)}
    {movies.length > 5 && <>
      <div className="home-library-expand" id={panel} inert={!all} aria-hidden={!all}>
        <div className="home-library-items">{loaded && movies.slice(5).map(render)}</div>
      </div>
      <button className="home-library-more" type="button" aria-expanded={all} aria-controls={panel}
        onClick={() => { setLoaded(true); setAll(previous => !previous) }}>
        <ChevronDown size={17} aria-hidden="true"/>{all ? t('Свернуть') : t('Показать ещё')}
      </button>
    </>}
  </>
}

export function HomeLibrary({ reminder, id, compact = false, expand, favorites, details, history, choices, watch, busy }: HomeLibraryProps) {
  const {watching,hide,undo}=useContinue(history)
  const watchedIds = new Set(watching.map(movie => movie.id))
  const series = favorites.filter(movie => movie.type === 'series' && !watchedIds.has(movie.id))
  const tracks = new Map(choices?.map(choice => [choice.id, choice]))
  const resumeHeading = t('Продолжить')
  const favoriteHeading = t('Любимые сериалы')
  return <aside id={id} className="home-library" aria-label={t('Мой просмотр')} data-compact={compact}
    onPointerDown={event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      const row = (event.target as Element).closest('button')
      if (!row || row.disabled) return
      const rect = row.getBoundingClientRect()
      row.style.setProperty('--press-x', (event.clientX - rect.left) + 'px')
      row.style.setProperty('--press-y', (event.clientY - rect.top) + 'px')
    }}>
    {!compact && undo}
    <LibraryGroup hasItems={watching.length > 0 || !expand} label={resumeHeading} icon={Play} compact={compact} expand={expand}>
      {watching.length ? <LibraryList movies={watching} render={movie => {
        const { quality, progress, episodeLabel, episodeShort } = resumeInfo(movie, tracks.get(movie.id))
        return <div className="resume-with-action" key={movie.id}><button data-resume-id={movie.id} className="home-library-item home-library-resume"
          type="button" disabled={busy != null} aria-busy={busy === movie.id} onClick={() => watch(movie)}>
          <span className="home-library-art"><MoviePoster movie={movie} decorative/></span>
          <span className="home-library-copy">
            <strong>{title(movie)}</strong>
            <small aria-label={[episodeLabel || t('Фильм'), progress].filter(Boolean).join(' · ')}>
              {[episodeShort || t(movie.type === 'series' ? 'Сериал' : 'Фильм'), progress].filter(Boolean).join(' · ')}
            </small>
            {quality && <small>{quality}</small>}
            <ResumeLine movie={movie}/>
          </span>
        </button>
        {!compact && <button className="resume-done remove-resume" type="button" title={getLanguage()==='en'?'Hide from Continue watching':'Убрать из «Продолжить»'}
          aria-label={(getLanguage()==='en'?'Hide · ':'Убрать из «Продолжить» · ')+title(movie)} onClick={()=>hide(movie)}><X size={15}/></button>}
        {window.kadr && <button className="resume-done" type="button" title={getLanguage()==='en'?'Mark as watched':'Уже просмотрено'}
          aria-label={(getLanguage()==='en'?'Mark as watched · ':'Уже просмотрено · ')+title(movie)}
          onClick={()=>void window.kadr?.markWatched(movie.id,true)}><Check size={15}/></button>}
        </div>
      }}/> : <p className="home-library-empty">{t('Нет незавершённых просмотров')}</p>}
    </LibraryGroup>
    {(series.length > 0 || expand) && <LibraryGroup hasItems={series.length > 0} label={favoriteHeading} icon={Bookmark} compact={compact} expand={expand}>
      {series.length === 0 && <p className="home-library-empty">{t('Сохранённых сериалов пока нет')}</p>}
      <LibraryList movies={series} render={movie => <button className="home-library-item" key={movie.id}
        type="button" onClick={() => details(movie)}>
        <span className="home-library-art"><MoviePoster movie={movie} decorative/></span>
        <span className="home-library-text">{title(movie)}</span>
      </button>}/>
    </LibraryGroup>}
    {!compact && reminder}
  </aside>
}

export function HomeResumeShelf({ history, choices, watch, more, busy }: ResumeProps & { more: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const {watching,hide,undo}=useContinue(history)
  if (!watching.length) return undo || null
  const tracks = new Map(choices?.map(choice => [choice.id, choice]))
  const heading = t('Продолжить просмотр')
  return <section className="home-resume-shelf" id="home-resume" aria-labelledby="home-resume-title" tabIndex={-1}>
    <div className="home-resume-heading">{undo}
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
        const { quality, progress, episodeLabel, episodeShort } = resumeInfo(movie, tracks.get(movie.id))
        return <div className="resume-wrap" key={movie.id}><button className="home-resume-card" type="button" disabled={busy != null}
          aria-busy={busy === movie.id} onClick={() => watch(movie)}>
          <span className="home-resume-cover"><MoviePoster movie={movie} decorative/>{quality && <small className="home-resume-quality">{quality}</small>}</span>
          <span className="home-resume-copy">
            <strong>{title(movie)}</strong>
            {episodeShort && <small aria-label={episodeLabel}>{episodeShort}</small>}
            <ResumeLine movie={movie}/>
            <small>{progress}</small>
          </span>
          </button>
        <button type="button" className="remove-resume" aria-label={(getLanguage()==='en'?'Hide · ':'Убрать из «Продолжить» · ')+title(movie)} onClick={()=>hide(movie)}><X size={16}/></button></div>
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
        <GlassButton type="button" className="round" aria-label={t('Закрыть')} onClick={close}><X size={20}/></GlassButton>
      </header>
      <HomeLibrary {...library}/>
    </div>
  </dialog>
}