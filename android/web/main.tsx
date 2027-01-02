import { TouchLock } from './TouchLock'
import { SleepTimer } from './SleepTimer'
import { similarPicks, likedSource } from '../../src/similar'
import { SimilarShelf } from '../../src/SimilarShelf'
import { useAssociations } from '../../src/useAssociations'
import { SearchHint, SearchHelp, MoodCaption, MoodShortcuts } from '../../src/SearchHelp'
import { createPortal } from 'react-dom'
import { useRatingProfile } from '../../src/useRatingProfile'
import { RateLater, Stars, SeasonRating, seasonVotes } from '../../src/TitleRating'
import { useRecommendationFeedback, RecommendationFeedback, type FeedbackControls } from '../../src/RecommendationFeedback'
import { accountKey } from '../../src/accountStorage'
import { SegmentedControl, Glass, Button as GlassButton } from 'glisse'
import { CardFacts, useGenreIcons } from '../../src/GenreDisplay'
import { Welcome } from '../../src/Welcome'
import { Presence, byTrend, communityPicks, useLive } from '../../src/LiveCommunity'
import { recommendations } from '../../src/recommendations'
import { useBrowseHeader } from '../../src/useBrowseHeader'
import { Audience, goal } from '../../src/Audience'
import { AmbientArtwork } from '../../src/AmbientArtwork'
import { appendCatalogPage } from '../../src/appendCatalogPage'
import { Channels } from '../../src/Channels'
import { TabBar } from './TabBar'
import { HomeGenres, HomeLibrarySheet, HomeResumeShelf, ALL_GENRES } from '../../src/HomeBrowse'
import { DetailProgress, ResumeLine, ResumeShelf, resumeCaption } from '../../src/ResumeShelf'
import { useSectionTransition } from '../../src/useSectionTransition'
import { quickAccess } from '../../src/quickAccess'
import { useViewingHistory, ViewingHistory } from '../../src/ViewingHistory'
import '../../electron/menu-icons.css'
import { AudioLines, Bookmark, ChevronLeft, ChevronRight, Download, Film, MonitorPlay, ChevronDown, Library, Maximize, Mic, Play, Search, X } from 'lucide-react'
import { usePosterRange } from '../../src/usePosterRange'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geologica'
import { MoviePoster, PosterLookup } from '../../src/MoviePoster'
import { genreLabel, getLanguage, useLanguage } from '../../src/i18n'
import type { Movie, SearchPhase } from '../../src/types'
import { SearchProgress } from '../../src/SearchProgress'
import { moodCandidates, moodIntent, viewerSearch } from '../../src/mood'
import { WatchPlan } from '../../src/WatchPlan'
import { finishAt } from '../../src/plan'
import { vibixPage, catalog, sources, type Format, type Source } from './catalog'
import { findMovies, lookupPosterMetadata, movieDetails } from './mobile-search'
import { mobileCommand, subscribeMobileEvents, useLanSync } from './lan-sync'
import { SyncPage } from './SyncPage'
import { UpdatePage, useAndroidUpdates } from './UpdatePage'
import { AccountMenu, applyMobileAccount, MobileProfile, MobileSettings, readMobileAccount, useMobileAccount, type AccountPage } from './MobileAccount'
import type { SyncLibrary } from './sync-types'
import { orderSources, preferredTrack, remember, type PlaybackChoice } from '../../electron/playback-choice.cjs'
import { collapsEpisodeUrl, episodeCoordinates } from '../../electron/library-sync.cjs'
import './mobile.css'
import './player.css'
import '../../src/liquid-material.css'
import '../../src/liquid-navigation.css'
import '../../src/desktop-lens.css'
import '../../src/press-response.css'
import '../../src/glass-buttons.css'
import { installPressResponse } from '../../src/press-response'

installPressResponse()


const shortFilms=async (minutes:number)=>(await vibixPage({type:'films',minutes:String(minutes),page:'1'}))?.movies||[]
const label = (ru: string, en: string) => getLanguage() === 'en' ? en : ru
const title = (movie: Movie) => getLanguage() === 'en' && movie.original ? movie.original : movie.title
const key = (movie: Movie) => String(movie.id)
const blocked = () => label('Видео пока недоступно.', 'Video is not available yet.')
const network = () => label('Проверьте интернет и повторите.', 'Check your connection and try again.')
type Episode = NonNullable<Movie['resumeEpisode']>
const firstEpisode: Episode = { season: 1, episode: 1 }
const episodeLabel = ({ season, episode }: Episode) => label(`Сезон ${season} · Серия ${episode}`, `Season ${season} · Episode ${episode}`)
type Page = 'home' | 'search' | 'library' | 'sync' | 'updates' | AccountPage
type ResumeMedia = { duration?: number; voice?: string; quality?: string }
type Collection = { saved: Movie[]; recent: Movie[]; scores: SyncLibrary['scores']; taste: SyncLibrary['taste'] }
const emptyTaste = { liked: [], disliked: [], hidden: [], genres: [], blockedGenres: [], seen: [] }
const initialCollection = (): Collection => {
  try {
    const data = JSON.parse(localStorage.getItem(accountKey('nova.mobile.library')) || '{}')
    const recent = (Array.isArray(data.recent) ? data.recent as Movie[] : []).map(movie => {
      const position = Number(localStorage.getItem(accountKey('nova.mobile.position.' + key(movie))))
      return movie.type === 'film' && !movie.resumePosition && position > 5 && position <= 200000 ? { ...movie, resumePosition: position } : movie
    })
    return { saved: Array.isArray(data.saved) ? data.saved : [], recent, scores: data.scores || {}, taste: data.taste || emptyTaste }
  } catch { return { saved: [], recent: [], scores: {}, taste: emptyTaste } }
}

function useCatalog(format: Format) {
  const [movies, setMovies] = useState<Movie[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError(false); setLoading(true)
    catalog(format, page, controller.signal).then(result => {
      setMovies(previous => appendCatalogPage(previous, result.movies))
      setHasMore(result.hasMore)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [format, page, attempt])
  const load = useCallback(() => error ? retry(i => i + 1) : setPage(i => i + 1), [error])
  return { movies, loading, error, hasMore, load }
}

function Cards({ movies, open, scores, feedback }: { feedback?:FeedbackControls; movies: Movie[]; open: (movie: Movie) => void; scores?: Collection['scores'] }) {
  const icons = useGenreIcons()
  return <div className="mobile-grid">{movies.map((movie,index) =>
    <MobileCard key={movie.id} movie={movie} open={open} icons={icons} eager={index<4}
      score={scores?.[movie.id]?.value} feedback={feedback}/>
  )}</div>
}

const MobileCard = memo(function MobileCard({ movie, open, icons, eager, score, feedback }: {
  movie: Movie; open: (movie: Movie) => void; icons: boolean; eager: boolean; score?: number; feedback?: FeedbackControls
}) {
  useLanguage()
  const {element,near} = usePosterRange(eager)
  return <div ref={element} className="mobile-card">
    <button className="mobile-card-open" onClick={() => open(movie)}>
      <span className="mobile-poster">{near && <MoviePoster movie={movie} lazy={false} thumbnail decorative/>}{movie.type==="series" && <span className="phone-series">{label("Сериал","Series")}</span>}</span>
      <strong>{title(movie)}</strong>
      <small>{score != null ? label('Моя оценка', 'My rating') + ' · ' + score + '/10'
        : movie.resumeEpisode && !movie.completed ? episodeLabel(movie.resumeEpisode) : movie.year || ''}</small>
      {!icons && movie.genres.length > 0 && <small>{movie.genres.map(genreLabel).join(' · ')}</small>}
    </button>
    {near && <CardFacts rating={movie.rating} genres={movie.genres} icons={icons}/>}
    {feedback && <div className="phone-vote-anchor"><RecommendationFeedback compact movie={movie} controls={feedback}/></div>}
  </div>
})

type TrackGroup = {
  kind: 'source' | 'audio'; name: string; choices: { name: string; detail?: string }[]
  value: number; choose: (index: number) => void
}

function PlayerControls({ groups }: { groups: TrackGroup[] }) {
  const panel = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState(groups[0].kind)
  const active = groups.find(g => g.kind === kind) || groups[0]
  useEffect(() => {
    const back = () => panel.current?.close()
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  const open = (next: TrackGroup['kind']) => {
    mobileCommand('selection-feedback')
    setKind(next)
    if (!panel.current?.open) {
      history.pushState({ ...history.state, picker: true }, '', location.href)
      panel.current?.showModal()
    }
  }
  const close = () => {
    panel.current?.close()
    if (history.state?.picker) history.back()
  }
  return <div className="player-controls" role="group" aria-label={label('Воспроизведение', 'Playback')}>
    <div className="player-island">{groups.map(group => {
      const Icon = group.kind === 'audio' ? AudioLines : MonitorPlay
      const selected = group.choices[group.value]?.name || group.name
      return <button key={group.kind} data-kind={group.kind} aria-haspopup="dialog"
        aria-label={group.name + ' · ' + selected} onClick={() => open(group.kind)}>
        <Icon size={20} aria-hidden="true"/>
        <span>{group.kind === 'audio' && !group.value ? group.name : selected}</span>
        <ChevronDown size={15} aria-hidden="true"/>
      </button>
    })}</div>
    <dialog className="track-sheet" ref={panel} aria-labelledby="track-title"
      onCancel={e => { e.preventDefault(); close() }}
      onClick={e => { if (e.target === panel.current) close() }}>
      <div className="track-surface">
        <header><strong id="track-title">{active.choices[active.value]?.name || active.name}</strong>
          <button onClick={close} aria-label={label('Закрыть','Close')}><X size={20}/></button>
        </header>
        <div className="source-choices" key={active.kind} role="group" aria-label={active.name} data-kind={active.kind}>
          {active.choices.map((choice, index) => index === active.value ? null : <button key={index} onClick={() => {
            mobileCommand('selection-feedback')
            close()
            active.choose(index)
          }}>
            {active.kind === 'source' && <span className="provider-mark" aria-hidden="true" data-provider={choice.name.trim()}>{choice.name.trim().charAt(0)}</span>}
            <span>{choice.name}</span>
            {choice.detail && <small className="source-detail">{choice.detail}</small>}
          </button>)}
        </div>
      </div>
    </dialog>
  </div>
}

const aboutLabel = (movie: Movie) => movie.type === 'series' ? label('О сериале', 'About the series') : label('О фильме', 'About the film')

function MovieFacts({ movie }: { movie: Movie }) {
  return <>
    {movie.description && <p>{movie.description}</p>}
    <dl className="detail-facts">
      {movie.directors && <><dt>{label('Режиссёр', 'Director')}</dt><dd>{movie.directors}</dd></>}
      {movie.actors && <><dt>{label('В ролях', 'Cast')}</dt><dd>{movie.actors}</dd></>}
      {movie.country && <><dt>{label('Страна', 'Country')}</dt><dd>{movie.country}</dd></>}
    </dl>
  </>
}

function MovieRatings({movie, score}: {movie: Movie; score?: number}) {
  if (!movie.rating && !movie.imdbRating && !score) return null
  return <div className="detail-ratings">
    {!!movie.rating && <span>{label('Кинопоиск', 'Kinopoisk')} <strong>{movie.rating.toFixed(1)}</strong></span>}
    {!!movie.imdbRating && <span>IMDb <strong>{movie.imdbRating.toFixed(1)}</strong></span>}
    {!!score && <span>{label('Ваша оценка', 'Your rating')} <strong>{score}/10</strong></span>}
  </div>
}

function PlayerCover({ movie, score, saved, toggleSaved }: {
  movie: Movie; score?: number; saved: boolean; toggleSaved: () => void
}) {
  const sheet = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const back = () => {
      sheet.current?.close()
      setOpen(false)
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    if (open && !sheet.current?.open) sheet.current?.showModal()
  }, [open])
  function show() {
    if (!sheet.current || open) return
    history.pushState({ ...history.state, playerInfo: true }, '', location.href)
    setOpen(true)
  }
  function dismiss() {
    if (!sheet.current?.open) return
    sheet.current.close()
    setOpen(false)
    if (history.state?.playerInfo) history.back()
  }
  return <>
    <button type="button" className="player-cover" aria-label={aboutLabel(movie) + ' · ' + title(movie)}
      aria-haspopup="dialog" aria-expanded={open} onClick={show}>
      <span className="player-art"><MoviePoster movie={movie} decorative lazy={false}/></span>
    </button>
    {createPortal(<dialog className="movie-sheet" ref={sheet} aria-labelledby="sheet-title"
      onCancel={event => { event.preventDefault(); dismiss() }}
      onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      {open && <article>
        <div className="sheet-tools">
          <strong>{aboutLabel(movie)}</strong>
          <SaveMovie saved={saved} toggle={toggleSaved}/>
          <button type="button" className="round" aria-label={label('Закрыть','Close')} onClick={dismiss}><X size={19}/></button>
        </div>
        <header>
          <div className="mobile-poster"><MoviePoster movie={movie} decorative lazy={false}/></div>
          <div>
            <h2 id="sheet-title">{title(movie)}</h2>
            {movie.original && movie.original !== title(movie) && <p>{movie.original}</p>}
            <p>{[movie.type==='series'?label('Сериал','Series'):label('Фильм','Film'), movie.year,
              movie.runtime && movie.runtime+label(' мин',' min'), movie.age && movie.age+'+'].filter(Boolean).join(' · ')}</p>
            <p>{movie.genres.map(genreLabel).join(' · ')}</p>
          </div>
        </header>
        <MovieRatings movie={movie} score={score}/>
        <div className="sheet-facts">
          {!movie.description && <p>{label('Описание пока недоступно.', 'No description available yet.')}</p>}
          <MovieFacts movie={movie}/>
        </div>
      </article>}
    </dialog>,document.body)}
  </>
}

function SaveMovie({ saved, toggle }: { saved: boolean; toggle: () => void }) {
  return <GlassButton className="round" aria-label={saved ? label('Удалить из коллекции', 'Remove from collection') : label('Сохранить', 'Save')}
    aria-pressed={saved} onClick={toggle}><Bookmark size={20} fill={saved ? 'currentColor' : 'none'} aria-hidden="true"/></GlassButton>
}

const choiceKey = 'nova.mobile.playbackChoices'
function playbackChoices(): PlaybackChoice[] {
  try {
    const data = JSON.parse(localStorage.getItem(accountKey(choiceKey)) || '[]')
    return Array.isArray(data) ? data.filter(c => Number.isSafeInteger(c?.id)).slice(0,100) : []
  } catch { return [] }
}

function Player({ more, movie, close, started, position, episode, knownHistory, previousWatch, existingScore, recordPosition, rate, saved, toggleSaved }: {
  more?:React.ReactNode; movie: Movie; close: () => void; started: () => void; position: number; episode?: Episode; knownHistory: boolean; previousWatch: number; existingScore?: number
  saved: boolean; toggleSaved: () => void
  recordPosition: (time: number, watched: number, complete: boolean, episode?: Episode, media?: ResumeMedia) => void; rate: (score: number) => void
}) {
  const [options, setOptions] = useState<Source[] | null>(null)
  const [selected, setSelected] = useState(0)
  const [voice, setVoice] = useState(0)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const prior = useRef(previousWatch)
  const [finished, setFinished] = useState(false)
  const offered = useRef(false)
  const seasonsOffered=useRef(new Set<number>())
  const [ratingSeason,setRatingSeason]=useState<number>()
  const [seriesEnd,setSeriesEnd]=useState(false)
  const episodeTime=useRef({key:'',total:0,start:0})
  const guide=useRef<{ends:Map<number,number>;last:number;ended:boolean}|undefined>(undefined)
  useEffect(()=>{
    if(movie.type!=='series'||!movie.imdbId||!/^tt[0-9]{7,10}$/.test(movie.imdbId))return
    const controller=new AbortController()
    const get=(path:string)=>fetch('https://api.tvmaze.com/'+path,{signal:controller.signal}).then(r=>r.json())
    void (async()=>{
      const show=await get('lookup/shows?imdb='+movie.imdbId)
      if(!Number.isSafeInteger(show.id))return
      const episodes=await get('shows/'+show.id+'/episodes')
      const ends=new Map<number,number>()
      for(const e of episodes)if(e.season>0 && e.number>0)ends.set(e.season,Math.max(ends.get(e.season)||0,e.number))
      if(!controller.signal.aborted)guide.current={ends,last:Math.max(...ends.keys()),ended:show.status==='Ended'}
    })().catch(()=>{})
    return ()=>controller.abort()
  },[movie.imdbId,movie.type])
  function finish() {
    if (offered.current) return
    offered.current = true
    goal('watch_complete')
    if (!existingScore) {setRatingSeason(undefined);setFinished(true)}
  }
  const [reported, setReported] = useState<{ streamUrl: string; episode?: Episode }>()
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [endTime,setEndTime]=useState('')
  const lastEnd=useRef('')
  const updateFinish=(duration:number,time:number,rate=1)=>{
    const next=finishAt(duration,time,Date.now(),rate)
    if(lastEnd.current!==next){lastEnd.current=next;setEndTime(next)}
  }
  const marathon=useRef(new Set<string>())
  const [checking,check]=useState(false)
  const [asleep,setAsleep]=useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const lastSaved = useRef(0)
  const resume = useRef({ position, episode: episodeCoordinates(episode) ?? (!knownHistory ? firstEpisode : undefined) })
  const pendingSeek = useRef(movie.type === 'film' ? position : 0)
  const [continueEpisode, setContinueEpisode] = useState(movie.type === 'series')
  const provider = options?.[selected]
  const stream = voice > 0 ? provider?.translations[voice - 1] : provider
  const isCollaps = Boolean(stream?.embedded && collapsEpisodeUrl(stream.url, firstEpisode))
  const initialEpisode = isCollaps && continueEpisode ? resume.current.episode : undefined
  const streamUrl = stream && (initialEpisode ? collapsEpisodeUrl(stream.url, initialEpisode, resume.current.position) : undefined) || stream?.url
  const currentEpisode = reported && reported.streamUrl === streamUrl ? reported.episode : initialEpisode
  const canChooseSource = (options?.length ?? 0) > 1
  const canChooseAudio = !!provider?.translations.length
  const showControls = !finished && (canChooseSource || canChooseAudio)
  useEffect(() => {
    const controller = new AbortController()
    if (retry) prepareSwitch()
    setOptions(null); setSelected(0); setVoice(0); setError(''); setReported(undefined)
    sources({ id: movie.id, imdbId: movie.imdbId, vibixId: movie.vibixId, type: movie.type }, controller.signal).then(result => {
      if (controller.signal.aborted) return
      const choice = playbackChoices().find(c => c.id === movie.id)
      const episode = movie.type === 'series' && resume.current.episode
      const ordered = orderSources(result, choice, 'Collaps', source =>
        Boolean(episode && source.embedded && collapsEpisodeUrl(source.url, episode)))
      const first = ordered[0]
      if (first) {
        const track = preferredTrack(first, choice)
        const compatible = !episode || !collapsEpisodeUrl(first.url, episode) ||
          (track >= 0 && collapsEpisodeUrl(first.translations[track].url, episode))
        setVoice(compatible ? track + 1 : 0)
      }
      setOptions(ordered)
      if (!result.length) setError(blocked())
    }).catch(() => { if (!controller.signal.aborted) setError(network()) })
    return () => controller.abort()
  }, [movie.id, movie.imdbId, movie.vibixId, movie.type, retry])
  const latest = useRef(resume.current)
  const rememberStream = (next: Source, audio: number) => {
    try {
      localStorage.setItem(accountKey(choiceKey), JSON.stringify(remember(playbackChoices(), movie.id, next, audio - 1)))
    } catch { /* Playback is still available when storage is full. */ }
  }
  const prepareSwitch = () => {
    const position = video.current?.currentTime || latest.current.position
    resume.current = { position, episode: latest.current.episode }
    pendingSeek.current = movie.type === 'film' ? position : 0
    setReported(undefined)
    setContinueEpisode(movie.type === 'series')
  }
  const selectProvider = (index: number, manual = true) => {
    if (index === selected && voice === 0) return
    const next = options?.[index]
    if (!next) return
    prepareSwitch()
    const audio = preferredTrack(next, playbackChoices().find(c => c.id === movie.id)) + 1
    if (manual) rememberStream(next, audio)
    setSelected(index)
    setVoice(audio)
    setError('')
  }
  const advance = () => {
    if (voice > 0) { prepareSwitch(); setVoice(0) }
    else if (options && selected + 1 < options.length) selectProvider(selected + 1, false)
    else setError(blocked())
  }
  const record = (ended = false, force = false) => {
    const element = video.current
    if (movie.type !== 'film' || !element || element.seeking || !Number.isFinite(element.currentTime) || !Number.isFinite(element.duration) || element.duration < 600) return
    const watched = Array.from({ length: element.played.length }, (_, i) => element.played.end(i) - element.played.start(i))
      .reduce((sum, range) => sum + range, 0)
    if (watched < 3) return
    if (!force && Date.now() - lastSaved.current < 5000) return
    lastSaved.current = Date.now()
    updateFinish(element.duration,element.currentTime,element.playbackRate)
    const complete = (ended || element.currentTime >= element.duration - Math.min(90,element.duration*.02)) &&
      (watched >= 120 || watched >= element.duration * .85 || (position > 0 && watched >= 3 && prior.current + watched >= element.duration * .85))
    latest.current = { position: element.currentTime, episode: undefined }
    recordPosition(complete ? 0 : Math.floor(element.currentTime), Math.floor(prior.current + watched), complete, undefined, {
      duration: element.duration,
      voice: voice > 0 ? provider?.translations[voice - 1]?.name : undefined,
      quality: element.videoHeight ? element.videoHeight + 'p' : undefined,
    })
    if (complete) finish()
  }
  const recordEmbedded = useRef(recordPosition)
  recordEmbedded.current = recordPosition
  function saveEmbedded(time: number, duration: number, watched: number, episode: Episode | undefined, final: boolean, media: ResumeMedia, seasonFinale=false) {
    const total = prior.current + watched
    updateFinish(duration,time)
    const atEnd = time>= duration - Math.min(90,duration*.02) && watched >= 3
    const season=episode?.season
    const key=season+':'+episode?.episode
    const clock=episodeTime.current
    if(clock.key!==key || clock.total>watched) clock.start=clock.total>watched?0:clock.total
    clock.key=key;clock.total=watched
    const enough=watched-clock.start>=120
    const meta=guide.current
    if(season && meta?.ends.has(season)){
      seasonFinale=meta.ends.get(season)===episode?.episode && (meta.ended||season<meta.last||seasonFinale)
      final=meta.ended && season===meta.last && seasonFinale
    }
    if (season && enough && atEnd && time>=duration-5 && !final && !seasonFinale && !marathon.current.has(key)) {
      marathon.current.add(key)
      if(marathon.current.size>=3){
        marathon.current.clear()
        check(true)
      }
    }
    const complete = atEnd && (movie.type === 'film' ? total >= duration * .85 || watched>=120 : final && enough)
    if(season && enough && atEnd && (seasonFinale||final) && !seasonsOffered.current.has(season)){
      seasonsOffered.current.add(season)
      if(!seasonVotes(movie.id)[season] || (final && !existingScore)){
        setRatingSeason(season);setSeriesEnd(final);setFinished(true)
        if(final){ offered.current=true;goal('watch_complete') }
      }
    }
    recordEmbedded.current(complete ? 0 : Math.floor(time), Math.floor(total), complete, episode, media)
    if (complete) finish()
  }
  useEffect(() => {
    if (!streamUrl || !isCollaps) return
    const origin = new URL(streamUrl).origin
    let activeEpisode = initialEpisode
    let activeId = 0
    let previous: { time: number; at: number } | undefined
    let watched = 0
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== origin || !event.data || typeof event.data !== 'object') return
      const { event: kind, id: providerId, season, episode, time, duration } = event.data
      if (!Number.isSafeInteger(Number(providerId)) || Number(providerId) < 1) return
      const id = Number(providerId)
      if (kind === 'changeEpisode' && movie.type === 'series') {
        activeEpisode = episodeCoordinates({ season: Number(season), episode: Number(episode) })
        latest.current = { episode: activeEpisode, position: 0 }
        setReported({ streamUrl, episode: activeEpisode })
        activeId = id
        previous = undefined
        return
      }
      if (kind !== 'viewProgress' || (activeId && activeId !== id) || (movie.type === 'series' && !activeEpisode) ||
          !Number.isFinite(time) || !Number.isFinite(duration) || duration <= 600 || time < 0 || time > duration || time > 200000) return
      activeId = id
      const at = performance.now()
      const last = previous
      previous = { time, at }
      if (!last) return
      const delta = time - last.time
      const elapsed = (at - last.at) / 1000
      if (delta <= 0 || delta > elapsed * 2.5 + 1) return
      watched += Math.min(delta, elapsed)
      latest.current = { position: time, episode: activeEpisode }
      saveEmbedded(time, duration, watched, activeEpisode, event.data.finalEpisode === true, {
        duration,
        voice: voice > 0 ? provider?.translations[voice - 1]?.name : undefined,
        quality: voice > 0 ? provider?.translations[voice - 1]?.quality : undefined,
      }, event.data.seasonFinale===true)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [streamUrl, initialEpisode, isCollaps, movie.type, provider, voice])

  useEffect(() => {
    if (!streamUrl || !stream?.embedded) return
    const url = new URL(streamUrl)
    const origin = url.origin
    const vibix = origin === 'https://delorean-bot.github.io' && url.pathname === '/NOVA/vibix.html'
    if (isCollaps || url.protocol !== 'https:') return
    let previous: { time: number; at: number; episode?: Episode } | undefined
    let watched = 0
    const read = ({source, origin: sender, data}: MessageEvent) => {
      if (source !== frame.current?.contentWindow || sender !== origin || data?.type !== (vibix ? 'nova:vibix-progress' : 'nova:video-progress')) return
      const { time, duration } = data
      const episode = movie.type === 'series' ? episodeCoordinates(data.episode) : undefined
      if (movie.type === 'series' && !episode) return
      if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 600 || time < 0 || time > duration || time > 200000) return
      const at = performance.now()
      const last = previous
      previous = { time, at, episode }
      if (!last || last.episode?.season !== episode?.season || last.episode?.episode !== episode?.episode) {
        setReported({ streamUrl, episode })
        return
      }
      const seconds = time - last.time
      const elapsed = (at - last.at) / 1000
      if (seconds <= 0 || seconds > elapsed * 2.5 + 1) return
      watched += Math.min(seconds, elapsed)
      latest.current = { position: time, episode }
      if (time < duration - 5 && Date.now() - lastSaved.current < 5000) return
      lastSaved.current = Date.now()
      const label = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 100) : undefined
      saveEmbedded(time, duration, watched, episode, vibix && data.finalEpisode === true, {
        duration, voice: label(data.voice), quality: label(data.quality),
      }, vibix && data.seasonFinale===true)
    }
    window.addEventListener('message', read)
    return () => window.removeEventListener('message', read)
  }, [streamUrl, stream?.embedded, movie.type, isCollaps])
  return <div className="player-page" data-controls={showControls}>
    <header className="player-heading">
      <GlassButton className="round player-action" aria-label={label('Назад', 'Back')} onClick={close}><ChevronLeft size={22} aria-hidden="true"/></GlassButton>
      <PlayerCover movie={movie} score={existingScore} saved={saved} toggleSaved={toggleSaved}/>
      <div className="player-copy">
        <div className="player-name"><h1 className="player-title">{title(movie)}</h1>{!!movie.year && <small>{movie.year}</small>}</div>
        {(currentEpisode||endTime)&&<p>{[currentEpisode&&episodeLabel(currentEpisode),endTime&&label('До ','Ends at ')+endTime].filter(Boolean).join(' · ')}</p>}
      </div>
      {!finished && !asleep && !checking && <SleepTimer english={getLanguage()==='en'} expire={()=>{
        if (document.fullscreenElement) void document.exitFullscreen().catch(()=>{})
        if (video.current) video.current.pause()
        else setAsleep(true)
      }}/>}
    </header>
    {stream && !asleep && !error && !finished && document.fullscreenEnabled &&
      <GlassButton className="round player-action player-fullscreen" aria-label={label('Полный экран', 'Full screen')}
        onClick={() => stage.current?.requestFullscreen().catch(() => undefined)}><Maximize size={20} aria-hidden="true"/></GlassButton>}
    <div className="mobile-video" data-mini={finished} ref={stage}>
      {!finished && !asleep && !checking && !error && stream && <TouchLock english={getLanguage()==='en'}/>}
      {finished && <section className="mobile-credits">
        <strong>{title(movie)}{ratingSeason && !seriesEnd ? ' · '+label('Сезон ','Season ')+ratingSeason : ''}</strong>
        {ratingSeason ? <SeasonRating movie={movie} season={ratingSeason} final={seriesEnd} overall={existingScore}
          rate={n=>{rate(n);goal('rate');setFinished(false)}} done={()=>setFinished(false)}/> :
          <Stars rate={n=>{rate(n);goal('rate');setFinished(false)}}/>}
        <button type="button" onClick={()=>setFinished(false)}><Maximize size={14}/>{label('Развернуть','Expand')}</button>
      </section>}
      {checking ? <div className="player-message"><p role="status">{label('Смотрите дальше?','Still watching?')}</p>
        <GlassButton className="pill" onClick={()=>{
          const last=latest.current.episode
          resume.current=last && guide.current && (guide.current.ends.get(last.season)||0)>last.episode
            ? {episode:{season:last.season,episode:last.episode+1},position:0} : latest.current
          check(false)
        }}>{label('Продолжить','Continue')}</GlassButton>
        <GlassButton className="pill" onClick={close}>{label('Завершить просмотр','Stop watching')}</GlassButton></div>
        : asleep ? <div className="player-message"><p role="status">{label('Таймер сна сработал','Sleep timer finished')}</p>
        <GlassButton className="pill" onClick={()=>{resume.current=latest.current;setAsleep(false)}}>{label('Продолжить просмотр','Resume playback')}</GlassButton></div>
        : error ? <div className="player-message" role="alert"><p>{error}</p><GlassButton className="pill" onClick={() => setRetry(i => i + 1)}>{label('Повторить', 'Retry')}</GlassButton></div>
        : !stream ? <p className="player-message player-loading" role="status">{label('Открываем видео…', 'Opening video…')}</p>
        : stream.embedded ? <iframe key={streamUrl} onError={advance} ref={frame} src={streamUrl} aria-label={title(movie)}
          sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; encrypted-media" allowFullScreen onLoad={started}/>
        : <video key={stream.url} ref={video} src={stream.url} controls autoPlay playsInline
          onCanPlay={event => {
            const element = event.currentTarget
            const time = pendingSeek.current
            pendingSeek.current = 0
            if (time <= 5 || element.currentTime > 2 || element.seeking || element.played.length || time >= element.duration - 5) return
            for (let i = 0; i < element.seekable.length; i++) {
              if (element.seekable.start(i) <= time && time <= element.seekable.end(i)) { element.currentTime = time; break }
            }
          }}
          onTimeUpdate={() => record()} onRateChange={()=>record(false,true)}
          onPause={() => record(false, true)} onPlaying={started} onEnded={() => record(true, true)} onError={advance}/>}
    </div>
    {provider && options && showControls &&
      <PlayerControls groups={([
        { kind: 'source', name: label('Источник','Source'), choices: options.map(item => ({ name: item.name })), value: selected, choose: selectProvider },
        { kind: 'audio', name: label('Озвучка','Audio'), value: voice,
          choices: [{ name: label('Авто','Auto') }, ...provider.translations.map(item => ({ name: item.name, detail: item.quality }))],
          choose: index => {
            prepareSwitch()
            rememberStream(provider, index)
            setVoice(index); setError('')
          } },
      ] satisfies TrackGroup[]).filter(g => g.choices.length > 1)}/>}
    <section className="player-info" aria-labelledby="player-about">
      <header>
        <div>
          <h2 id="player-about">{aboutLabel(movie)}</h2>
          <small>{[movie.year, movie.age && movie.age + '+', ...movie.genres].filter(Boolean).join(' · ')}</small>
        </div>
        <SaveMovie saved={saved} toggle={toggleSaved}/>
      </header>
      <MovieRatings movie={movie} score={existingScore}/>
      {more}
      <MovieFacts movie={movie}/>
    </section>
  </div>
}

function useMovieSearch(query: string, active: boolean) {
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ query: '', movies: [] as Movie[], nextPage: null as number | null })
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('done')
  const [phase, setPhase] = useState<SearchPhase>('catalog')
  const reset = useCallback(() => { setPage(1); setStatus('loading') }, [])
  useEffect(() => {
    if (!active || !query) return
    const controller = new AbortController()
    setStatus('loading')
    setPhase('catalog')
    const timer = window.setTimeout(async () => {
      try {
        const mood = moodIntent(query)
        const found = mood
          ? await moodCandidates(mood, title=>findMovies(title,1,controller.signal,()=>{},()=>{}),
            type=>catalog(type,2,controller.signal))
          : await findMovies(query, page, controller.signal, movies => {
          if (!controller.signal.aborted && movies.length) setResult({ query, movies, nextPage: null })
        }, phase => {
          if (!controller.signal.aborted) setPhase(phase)
        })
        if (controller.signal.aborted) return
        setResult(previous => ({
          query, nextPage: found.nextPage,
          movies: appendCatalogPage(page > 1 && previous.query === query ? previous.movies : [], found.movies),
        }))
        setStatus('done')
      } catch {
        if (!controller.signal.aborted) setStatus('error')
      }
    }, page === 1 ? 300 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [active, query, page, attempt])
  return {
    movies: result.query === query ? result.movies : [],
    status,
    phase,
    loadMore: result.query === query && result.nextPage ? () => setPage(result.nextPage!) : null,
    reset,
    retry: () => setAttempt(previous => previous + 1),
  }
}

function App() {
  const english = useLanguage() === 'en'
  const { account, patchAccount } = useMobileAccount()
  const started = true
  const [position, setPosition] = useState<{ page: Page; movie?: Movie; playing?: boolean; quickLibrary?: boolean }>({ page: 'home' })
  const [format, setFormat] = useState<Format>('films')
  const content = useRef<HTMLElement>(null)
  // Keep the search field, scroll anchors and player alive across data updates.
  const screen = position.movie ? (position.playing ? 'player' : 'details-' + position.movie.id)
    : position.page === 'home' ? format : position.page
  useSectionTransition(content, screen)
  const [library, setLibrary] = useState(initialCollection)
  const [query, setQuery] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'pending' | 'unavailable'>('idle')
  const [details, setDetails] = useState<Movie>()
  const [feedback, setFeedback] = useState<{ movie: Movie; previousIndex: number; id: number }>()
  const feedbackId = useRef(0)
  const replica = useMemo(() => ({ favorites: library.saved, history: library.recent, scores: library.scores, taste: library.taste }), [library])
  const sync = useLanSync(replica, next => setLibrary({ saved: next.favorites, recent: next.history, scores: next.scores, taste: next.taste }))
  const openUpdates = useCallback(() => {
    if (history.state?.page !== 'updates') history.pushState({ page: 'updates' }, '', location.pathname)
    setPosition({ page: 'updates' })
    window.scrollTo(0, 0)
  }, [])
  const films = useCatalog('films')
  const series = useCatalog('series')
  const feed = format === 'films' ? films : series
  const item = position.movie
  const movie = useMemo(() => item && details?.id === item.id ? {
    ...item, ...details, poster: details.poster || item.poster, cover: item.cover || details.cover,
    description: details.description || item.description,
  } : item, [item, details])
  const movieId = item?.id
  const activeQuery = query.trim()
  const associations = useAssociations(position.page === 'search' && !item && !moodIntent(activeQuery) ? activeQuery : '', movieDetails,library.recent,library.scores)
  const canSearch = activeQuery.length >= 2 || /^[1-9]$/.test(activeQuery)
  const search = useMovieSearch(canSearch ? activeQuery : '', position.page === 'search' && !item)
  const nextPage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    history.replaceState({ page: 'home' }, '', location.pathname)
    const back = (event: PopStateEvent) => setPosition(event.state ?? { page: 'home' })
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  const updates = useAndroidUpdates(openUpdates)
  useEffect(() => { localStorage.setItem(accountKey('nova.mobile.library'), JSON.stringify(library)) }, [library])
  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(current => current?.id === feedback.id ? undefined : current), 5200)
    return () => window.clearTimeout(timer)
  }, [feedback])
  useEffect(() => {
    if (!movieId) return
    const controller = new AbortController()
    movieDetails(movieId, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetails(result)
    }).catch(() => {})
    return () => controller.abort()
  }, [movieId])
  useEffect(() => {
    if (position.page !== 'home' || movie || !feed.hasMore || feed.loading || feed.error || !nextPage.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      feed.load()
    }, { rootMargin: '600px' })
    observer.observe(nextPage.current)
    return () => observer.disconnect()
  }, [position.page, movie, feed.hasMore, feed.loading, feed.error, feed.load])
  const offsets = useRef(new Map<string, number>())
  const navigate = useCallback((next: typeof position) => {
    if (!movie) offsets.current.set(screen, window.scrollY)
    const key = next.page === 'home' ? format : next.page
    const url = location.pathname + (next.playing ? '#watch' : '')
    if (position.quickLibrary) history.replaceState(next, '', url)
    else history.pushState(next, '', url)
    setPosition(next)
    window.scrollTo(0, 0)
    const top = !next.movie && offsets.current.get(key)
    if (top) requestAnimationFrame(() => { if (history.state?.page === next.page) window.scrollTo(0, top) })
  }, [movie, screen, format, position.quickLibrary])
  const open = useCallback((item: Movie) => navigate({ page: position.page, movie: item }), [navigate, position.page])
  const mark = (item: Movie) => setLibrary(previous => previous.recent[0]?.id === item.id ? previous :
    { ...previous, recent: [{ ...item, ...previous.recent.find(saved => saved.id === item.id), openedAt: new Date().toISOString() },
      ...previous.recent.filter(saved => saved.id !== item.id)].slice(0, 80) })
  const progress = movie && library.recent.find(item => item.id === movie.id)
  const resumeAt = progress && !progress.completed ? progress.resumePosition ?? 0 : 0
  const resumeEpisode = progress && !progress.completed ? episodeCoordinates(progress.resumeEpisode) : undefined
  const recordPosition = (item: Movie, time: number, watched: number, completed: boolean, episode?: Episode, media?: ResumeMedia) => {
    localStorage.removeItem(accountKey('nova.mobile.position.' + key(item)))
    setLibrary(previous => {
      const old = previous.recent.find(entry => entry.id === item.id)
      const episodeWatch={...old?.episodeWatch}
      if(episode){
        const key=episode.season+':'+episode.episode
        const delta=Math.max(0,watched-(old?.watchedSeconds||0))
        episodeWatch[key]=Math.min(media?.duration||200000,(episodeWatch[key]||0)+delta)
      }
      const current = { ...item, ...old, episodeWatch:Object.fromEntries(Object.entries(episodeWatch).slice(-100)), resumePosition: time, resumeEpisode: episode, completed: completed || old?.completed,
        watchedDuration: media?.duration, resumeVoice: media?.voice, resumeQuality: media?.quality,
        watchedSeconds: Math.max(watched, old?.watchedSeconds || 0), lastWatchedAt: new Date().toISOString() }
      return { ...previous, recent: [current, ...previous.recent.filter(entry => entry.id !== item.id)].slice(0, 80) }
    })
  }
  const isSaved = !!movie && library.saved.some(item => item.id === movie.id)
  const toggleSaved = (item: Movie) => {
    mobileCommand('selection-feedback')
    const previousIndex = library.saved.findIndex(saved => saved.id === item.id)
    const original = library.saved[previousIndex] ?? item
    setLibrary(previous => {
      const remaining = previous.saved.filter(saved => saved.id !== item.id)
      return { ...previous, saved: previousIndex < 0 ? [item, ...remaining] : remaining }
    })
    setFeedback({ movie: original, previousIndex, id: ++feedbackId.current })
  }
  const nav = [
    {page:'home', name: label('Главная', 'Home')},
    {page:'library', name: label('Медиатека', 'Library')},
    {page:'search', name: label('Поиск', 'Search')},
  ] as const
  const matches = useMemo(() => activeQuery && position.page==='search' && !item ? viewerSearch(
    [...films.movies, ...series.movies, ...library.saved, ...library.recent], [...search.movies, ...associations.movies], activeQuery, associations.learned,
    {history:library.recent,favorites:library.saved,taste:library.taste,scores:library.scores},
  ) : [], [activeQuery, position.page, item, films.movies, series.movies, library, search.movies, associations.movies, associations.learned])
  const viewing = useViewingHistory(library.recent)
  const catalogMovies = useMemo(() => feed.movies.filter(item => !viewing.excluded.has(item.id)), [feed.movies, viewing.excluded])
  const [homeGenre, setHomeGenre] = useState(ALL_GENRES)
  const homeGenres = useMemo(() => [...new Set(catalogMovies.flatMap(item => item.genres))]
    .sort((a,b) => genreLabel(a).localeCompare(genreLabel(b), getLanguage())), [catalogMovies, english])
  const showPicks = position.page === 'home' && !item && homeGenre === ALL_GENRES
  const pickFeedback = useRecommendationFeedback(showPicks)
  const [lastRated,setLastRated] = useState<Movie|null>(null)
  const scoreMovie=(movie:Movie,value:number)=>{
    if(value>=7)setLastRated(movie)
    setLibrary(old=>({...old,scores:{...old.scores,[movie.id]:{movie,value}}}))
  }
  const similarSource = useMemo(()=>movie ? (library.scores[movie.id]?.value>=7 ? movie : undefined)
    : showPicks ? likedSource({...library,history:library.recent},lastRated) : undefined,[movie,library,showPicks,lastRated])
  const related = useMemo(()=>similarSource ? similarPicks(similarSource,[...films.movies,...series.movies,...library.saved],
    {...library,history:library.recent,skip:new Set(pickFeedback.profile.filter(v=>v.value<0).map(v=>v.id))}) : [],
    [similarSource,films.movies,series.movies,library,pickFeedback.profile])
  const similarShelf = similarSource && <SimilarShelf key={similarSource.id} source={similarSource} items={related} open={open}/>
  const ratingSources=useMemo(()=>[library.recent,library.saved,series.movies],[library.recent,library.saved,series.movies])
  const learned=useRatingProfile(library.scores,library.taste,pickFeedback.savedVotes,ratingSources)
  const personal = useMemo(() => {
    if (!showPicks) return []
    if (!library.recent.some(item => item.watchedSeconds && item.watchedSeconds >= 120) &&
        !Object.keys(learned).length && !pickFeedback.profile.length && !library.saved.length && !library.taste.liked.length) return []
    const pool = [...films.movies, ...series.movies].filter(movie=>!viewing.excluded.has(movie.id))
    return recommendations(pool, library.recent, library.saved, Math.floor(Date.now() / 86400000),
      library.taste.seen, library.taste, learned, pickFeedback.profile).slice(0, 6)
  }, [showPicks, films.movies, series.movies, viewing.excluded, library, learned, pickFeedback.profile])
  const {data: audience} = useLive(true)
  const [ratedIds,setRatedIds] = useState<number[]>([])
  useEffect(() => {
    const request = new AbortController()
    fetch('https://raw.githubusercontent.com/DeLorean-bot/NOVA/community-ratings/ratings.json', {
      signal:request.signal, credentials:'omit', redirect:'error'
    }).then(response => response.json()).then(data => {
      if (data.version === 1 && Array.isArray(data.ratings)) {
        setRatedIds(data.ratings.slice(0,12).map((rating: {id:number}) => rating.id).filter(Number.isSafeInteger))
      }
    }).catch(() => {})
    return () => request.abort()
  }, [])
  const choices = useMemo(() => {
    if (!showPicks) return []
    const byId = new Map(catalogMovies.map(movie => [movie.id, movie]))
    const rated = ratedIds.flatMap(id => byId.get(id) ?? [])
    return communityPicks(catalogMovies, rated, audience?.trending ?? []).slice(0,6)
  }, [showPicks,ratedIds,catalogMovies,audience?.trending])
  const homeMovies = useMemo(() => homeGenre === ALL_GENRES ? byTrend(catalogMovies,audience?.trending)
    : catalogMovies.filter(item => item.genres.includes(homeGenre)), [homeGenre, catalogMovies,audience?.trending])
  const slides = useMemo(()=>catalogMovies.filter(item=>item.cover).slice(0,8),[catalogMovies])
  const [slide,setSlide]=useState(0)
  const currentSlide=slide % Math.max(1,slides.length)
  const homeArtwork = slides[currentSlide]
  const hero = homeGenre === ALL_GENRES ? homeArtwork : undefined
  const searchSuggestions = useMemo(() => quickAccess(
    [library.recent, library.saved, films.movies, series.movies], viewing.excluded,
  ), [library.recent, library.saved, films.movies, series.movies, viewing.excluded])
  const changeQuery = useCallback((value: string) => {
    offsets.current.delete("search")
    if (window.scrollY) window.scrollTo(0, 0)
    if (value.trim() !== activeQuery) search.reset()
    setQuery(value)
  }, [activeQuery, search.reset])
  const replaceQuery = (value: string) => { changeQuery(value); searchInput.current?.focus() }
  useBrowseHeader(started && position.page === 'home' && !movie && !position.quickLibrary)
  const isSearchPage = position.page === 'search' && !movie
  useEffect(() => {
    if (!isSearchPage) { setVoiceStatus('idle'); return }
    return subscribeMobileEvents(({ event, data }) => {
      if (event === 'voice-search-unavailable') setVoiceStatus('unavailable')
      if (event !== 'voice-search-result') return
      setVoiceStatus('idle')
      const spoken = (data as { query?: unknown } | null)?.query
      if (typeof spoken === 'string' && spoken.trim()) changeQuery(spoken.slice(0, 500))
    })
  }, [isSearchPage, changeQuery])
  const isPersonalPage = ['profile', 'settings', 'sync', 'updates', 'ratings', 'history'].includes(position.page)
  const collectionNotice = <div className="mobile-feedback">
    {feedback && <div className="feedback-message" key={feedback.id}>
      <span className="feedback-art"><MoviePoster movie={feedback.movie} lazy={false} decorative/></span>
      <span className="feedback-copy" role="status" aria-atomic="true">
        <strong>{title(feedback.movie)}</strong>
        <span>{feedback.previousIndex < 0 ? label('В коллекции', 'Saved') : label('Удалено', 'Removed')}</span>
      </span>
      <button className="feedback-undo" onClick={() => {
        mobileCommand('selection-feedback')
        setLibrary(previous => {
          const saved = [...previous.saved]
          const index = saved.findIndex(entry => entry.id === feedback.movie.id)
          if (feedback.previousIndex < 0) {
            if (index < 0) return previous
            saved.splice(index, 1)
          } else {
            if (index >= 0) return previous
            saved.splice(feedback.previousIndex, 0, feedback.movie)
          }
          return { ...previous, saved }
        })
        setFeedback(undefined)
      }}>{label('Отменить', 'Undo')}</button>
      <GlassButton className="round" aria-label={label('Закрыть уведомление', 'Dismiss notification')} onClick={() => setFeedback(undefined)}><X size={16}/></GlassButton>
    </div>}
  </div>
  if (movie && position.playing) return <><Presence platform="android" movie={progress}/><Player more={similarShelf} key={movie.id} movie={movie} close={() => history.back()} started={() => { associations.played(movie); mark(movie) }} position={resumeAt>20 && Date.now()-Date.parse(progress?.lastWatchedAt || '')>=48*3600000 ? resumeAt-15 : resumeAt}
    episode={resumeEpisode} knownHistory={Boolean(progress)} previousWatch={progress?.watchedSeconds || 0} existingScore={library.scores[movie.id]?.value} saved={isSaved} toggleSaved={() => toggleSaved(movie)}
    recordPosition={(time, watched, complete, episode, media) => recordPosition(movie, time, watched, complete, episode, media)}
    rate={value => scoreMovie(movie,value)}/>
    {collectionNotice}</>
  const home = position.page === 'home' && !movie
  const openQuickLibrary = () => {
    const next = { page: 'home', quickLibrary: true } as const
    history.pushState(next, '', location.pathname)
    setPosition(next)
  }
  return <div className="mobile-shell">
    <AmbientArtwork hold={!movie && ['profile','settings','sync','updates'].includes(position.page)} movies={movie ? [movie]
      : position.page === 'library' && library.saved.length ? library.saved.slice(0, 12)
      : isSearchPage && matches.length ? matches.slice(0, 12)
      : homeMovies.slice(0, 12)}/>
    <Presence platform="android"/>
    <div className="mobile-chrome" data-home={home} data-search={position.page === 'search' && !movie}>
    <header className="mobile-bar" data-home={position.page === 'home' && !movie} data-search={position.page === 'search' && !movie}>
      {(movie || isPersonalPage) && <GlassButton className="round" aria-label={label('Назад', 'Back')} onClick={() => history.back()}><ChevronLeft/></GlassButton>}
      {!movie && position.page === 'home' && <SegmentedControl className="nova-mobile-formats"
        aria-label={label('Каталог','Catalog')} value={format}
        items={[{value:'films',label:label('Фильмы','Movies')},{value:'series',label:label('Сериалы','TV shows')}]}
        onValueChange={value => { setHomeGenre(ALL_GENRES); window.scrollTo(0,0); setFormat(value === 'films' ? 'films' : 'series') }}/>}
      {isSearchPage && <><form className="mobile-search" role="search" onSubmit={event => {
          event.preventDefault()
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
        }}>
          <GlassButton type="submit" className="round mobile-search-submit" aria-label={label('Поиск', 'Search')} disabled={!query.trim()}><Search size={19} aria-hidden="true"/></GlassButton>
          <span className="hint-field"><input ref={searchInput} type="search" enterKeyHint="search" aria-label={label('Поиск в каталоге', 'Search the catalog')}
            value={query} maxLength={500} onChange={event => changeQuery(event.target.value)}
            />{!query && <SearchHint english={english}/>}</span>
          <GlassButton className="round search-clear" hidden={!query} type="button" aria-label={label('Очистить', 'Clear')} onClick={() => { changeQuery(''); searchInput.current?.focus() }}><X size={18}/></GlassButton>
        </form>
        <GlassButton type="button" className="round mobile-voice" aria-label={label('Голосовой поиск', 'Voice search')} disabled={voiceStatus === 'pending'} onClick={() => {
          searchInput.current?.blur()
          setVoiceStatus(mobileCommand(english ? 'voice-search-en' : 'voice-search-ru') ? 'pending' : 'unavailable')
        }}><Mic size={19} aria-hidden="true"/></GlassButton>
      </>}
      {!movie && position.page === 'library' && <h1>{label('Медиатека', 'Library')}</h1>}
      <AccountMenu account={account} historyCount={library.recent.length} ratingsCount={Object.keys(library.scores).length} open={page => {
        if (position.page !== page || movie) navigate({ page })
      }}/>
    </header>
    {home && <div className="home-tools mobile-home-tools">
      <GlassButton type="button" className="home-tool" aria-haspopup="dialog" aria-label={label('Мой просмотр', 'My viewing')}
        onClick={openQuickLibrary}><Library size={19} aria-hidden="true"/></GlassButton>
      <HomeGenres genres={homeGenres} selected={homeGenre} select={value => { setHomeGenre(value); window.scrollTo(0, 0) }}/>
    </div>}
    </div>
    {home && position.quickLibrary && <HomeLibrarySheet close={()=>history.back()}
      favorites={library.saved} details={open} history={library.recent} choices={playbackChoices()}
      watch={item=>navigate({page:'home',movie:item,playing:true})}/>}
    <main ref={content}>
      {position.page !== 'updates' && !movie && (updates.status.phase === 'ready' || updates.status.phase === 'available') &&
        <GlassButton className="mobile-update-banner" onClick={openUpdates}><Download size={19}/>
          <span>{updates.status.phase === 'ready' ? label('Обновление готово', 'Update ready') : label('Доступно обновление', 'Update available')}</span>
          <ChevronRight size={17} aria-hidden="true"/>
        </GlassButton>}
      {movie ? <article className="movie-detail-mobile">
        <Glass className="detail-lead">
          {movie.cover && <img className="detail-backdrop" src={movie.cover} alt="" decoding="async"/>}
          <div className="mobile-poster detail-poster"><MoviePoster movie={movie} lazy={false} decorative/></div>
          <div className="detail-heading">
            <h1>{title(movie)}</h1>
            {movie.original && movie.original !== title(movie) && <p>{movie.original}</p>}
            <p>{[movie.type === 'series' ? label('Сериал', 'Series') : label('Фильм', 'Film'), movie.year,
              movie.age ? movie.age + '+' : '', ...movie.genres].filter(Boolean).join(' · ')}</p>
            <MovieRatings movie={movie} score={library.scores[movie.id]?.value}/>
          </div>
          <div className="detail-playback">
            <DetailProgress movie={progress} film={movie}/>
            <div className="detail-actions">
              <GlassButton variant="filled" className="primary" onClick={() => navigate({ ...position, playing: true })}><Play size={18} aria-hidden="true"/>
                {progress?.completed ? label('Смотреть снова', 'Watch again') : resumeCaption(progress) ? label('Продолжить', 'Resume') : label('Смотреть', 'Watch')}</GlassButton>
              {movie.trailer?.startsWith('https://') && <a className="pill trailer-link" href={movie.trailer} aria-label={label('Трейлер', 'Trailer')}><Film size={19} aria-hidden="true"/><span>{label('Трейлер', 'Trailer')}</span></a>}
              <SaveMovie saved={isSaved} toggle={() => toggleSaved(movie)}/>
            </div>
          </div>
        </Glass>
        {movie.type==='series' ? <SeasonRating movie={{...movie,episodeWatch:progress?.episodeWatch,resumeEpisode:progress?.resumeEpisode}}
          overall={library.scores[movie.id]?.value} rate={n=>scoreMovie(movie,n)}/> :
          <Stars value={library.scores[movie.id]?.value} rate={n=>scoreMovie(movie,n)}/>}
        {progress && <button className="pill" onClick={()=>setLibrary(old=>({...old,recent:old.recent.map(row=>row.id===movie.id?{...row,completed:!row.completed}:row)}))}>
          {progress.completed?label('Вернуть в «Продолжить»','Resume later'):label('Уже просмотрено','Mark as watched')}
        </button>}
        {similarShelf}
        <div className="detail-info">
          {movie.description && <h2>{aboutLabel(movie)}</h2>}
          <MovieFacts movie={movie}/>
        </div>
      </article> : position.page === 'profile' ? <MobileProfile summary={<ViewingHistory data={viewing} english={getLanguage() === 'en'}/>} account={account} change={patchAccount} open={page => navigate({ page })}/>
        : position.page === 'settings' ? <MobileSettings account={account} change={patchAccount} openSync={() => navigate({ page: 'sync' })} openUpdates={openUpdates}/>
        : position.page === 'history' ? <>
          <h1>{label('История просмотров', 'Watch history')}</h1>
          {library.recent.length ? <Cards movies={library.recent} open={open}/> : <p>{label('История просмотров пуста.', 'Your watch history is empty.')}</p>}
        </> : position.page === 'ratings' ? <>
          <h1>{label('Мои оценки', 'My ratings')}</h1>
          {Object.keys(library.scores).length
            ? <Cards movies={Object.values(library.scores).map(score => score.movie)} scores={library.scores} open={open}/>
            : <p>{label('Здесь появятся оценки после просмотра.', 'Ratings will appear here after watching.')}</p>}
        </> : position.page === 'sync' ? <SyncPage sync={sync} english={english}/>
        : position.page === 'updates' ? <UpdatePage updates={updates} english={english}/> : position.page === 'library' ? <>
        <Channels native={{command: mobileCommand, subscribe: subscribeMobileEvents}}/>
        <WatchPlan pool={films.movies} history={library.recent} saved={library.saved} scores={learned} taste={library.taste} votes={pickFeedback.profile} open={open} load={shortFilms}/>
        <ResumeShelf history={library.recent} watch={item => navigate({ page: 'library', movie: item, playing: true })}/>
        {library.recent.length > 0 && <><h2>{label('Недавнее', 'Recent')}</h2><Cards movies={library.recent} open={open}/></>}
        {Object.keys(library.scores).length > 0 && <><h2>{label('Мои оценки', 'My ratings')}</h2>
          <Cards movies={Object.values(library.scores).map(score => score.movie)} scores={library.scores} open={open}/>
        </>}
        <h2>{label('Коллекция', 'Collection')}</h2>
        {library.saved.length ? <Cards movies={library.saved} open={open}/> : <><p>{label('Нажмите на закладку у фильма или сериала, чтобы сохранить его здесь.', 'Tap the bookmark on a movie or show to save it here.')}</p>
          <button className="library-discover" onClick={() => navigate({page:'search'})}><Search size={17}/>{label('Найти фильм', 'Find a movie')}</button></>}
      </> : position.page === 'search' ? <>
        <div className="mobile-search-status">
          {voiceStatus === 'unavailable' && <p role="status">{label('Голосовой ввод недоступен на этом устройстве.', 'Voice input is unavailable on this device.')}</p>}
          {canSearch && search.status === 'loading' && <SearchProgress phase={search.phase}/>}
        </div>
        {!!activeQuery && <MoodCaption english={english} query={activeQuery}/>}
        {!activeQuery && !!searchSuggestions.length && <MoodShortcuts english={english} replace={replaceQuery}/>}
        {!activeQuery && !searchSuggestions.length && <SearchHelp english={english} query="" replace={replaceQuery}/>}
        {activeQuery && !canSearch && <p role="status">{label('Введите ещё одну букву.', 'Type one more letter.')}</p>}
        {!activeQuery && searchSuggestions.length > 0 && <section className="search-suggestions">
          <h2>{label('Быстрый доступ', 'Quick access')}</h2>
          {searchSuggestions.map(entry => <button key={entry.id} onClick={() => open(entry)}>
            <span className="quick-poster"><MoviePoster movie={entry} decorative/></span>
            <span>
              <strong>{title(entry)}</strong>
              <small>{resumeCaption(entry) || [entry.year, ...entry.genres.slice(0, 2)].filter(Boolean).join(' · ')}</small>
              <ResumeLine movie={entry}/>
            </span>
            <ChevronRight size={17} aria-hidden="true"/>
          </button>)}
        </section>}
        {canSearch && <>
          {!!matches.length && <Cards movies={matches} open={entry=>{ associations.select(entry); open(entry) }}/>}
          {!matches.length && search.status === 'done' && <SearchHelp english={english} query={query} replace={replaceQuery}/>}
          {search.status === 'error' && <><p role="alert">{network()}</p><GlassButton className="pill" onClick={search.retry}>{label('Повторить', 'Retry')}</GlassButton></>}
          {search.loadMore && search.status === 'done' && <GlassButton className="pill" onClick={search.loadMore}>{label('Ещё результаты', 'More results')}</GlassButton>}
        </>}
      </> : <div className="home-feed">
        {hero && <div className="hero-feature">
          <button className="mobile-hero" onClick={() => open(hero)}>
            <img src={hero.cover} alt="" decoding="async"/>
            <span>
              <strong>{title(hero)}</strong>
              <span className="feature-meta">{[hero.year, ...hero.genres.slice(0, 2), hero.age && hero.age + '+'].filter(Boolean).join(' · ')}</span>
              <small>{label('Подробнее', 'Details')}<ChevronRight size={16} aria-hidden="true"/></small>
            </span>
          </button>
          {slides.length>1 && <div className="phone-slides">
            <button aria-label={label('Назад','Previous')} onClick={()=>setSlide((currentSlide+slides.length-1)%slides.length)}><ChevronLeft size={17}/></button>
            <span aria-live="polite">{currentSlide+1} / {slides.length}</span>
            <button aria-label={label('Далее','Next')} onClick={()=>setSlide((currentSlide+1)%slides.length)}><ChevronRight size={17}/></button>
          </div>}
          <SaveMovie saved={library.saved.some(entry => entry.id === hero.id)} toggle={() => toggleSaved(hero)}/>
        </div>}
        <HomeResumeShelf history={library.recent} choices={playbackChoices()}
          watch={item=>navigate({page:'home',movie:item,playing:true})} more={()=>navigate({page:'library'})}/>
        {homeGenre===ALL_GENRES && <RateLater history={library.recent} scores={library.scores} rate={scoreMovie}/>}
        {similarShelf}
        {homeGenre === ALL_GENRES && personal.length > 0 && <>
          <h2>{label('Для вас', 'For you')}</h2>
          <Cards movies={personal} open={open} feedback={pickFeedback.controls}/>
        </>}
        {homeGenre === ALL_GENRES && choices.length > 0 && <>
          <h2>{label('Выбор пользователей','Community picks')}</h2>
          <Cards movies={choices} open={open}/>
        </>}
        <h1>{homeGenre === ALL_GENRES ? label('В тренде', 'Trending') : genreLabel(homeGenre)}</h1>
        <Cards movies={homeMovies} open={open}/>
        {feed.loading && <p role="status">{label('Загружаем каталог…', 'Loading catalog…')}</p>}
        {feed.error && <p role="alert">{network()}</p>}
        {feed.error && !feed.loading && <GlassButton className="pill" onClick={feed.load}>{label('Повторить', 'Retry')}</GlassButton>}
        <div ref={nextPage} aria-hidden="true"/>
      </div>}
    </main>
    <TabBar tabs={nav} label={label('Навигация', 'Navigation')}
      active={isPersonalPage ? 'library' : position.page}

      select={page => {
        if (position.page === 'search' && page === 'search' && !movie) {
          searchInput.current?.focus()
          searchInput.current?.select()
          return
        }
        if (position.page !== page || movie) {
          mobileCommand('selection-feedback')
          navigate({ page })
        } else {
          const instant = document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches
          window.scrollTo({top: 0, behavior: instant ? 'instant' : 'smooth'})
        }
      }}/>
    {collectionNotice}
  </div>
}

createRoot(document.getElementById('root')!).render(<Welcome mobile><PosterLookup.Provider value={lookupPosterMetadata}><Audience platform="android"/><App/></PosterLookup.Provider></Welcome>)
