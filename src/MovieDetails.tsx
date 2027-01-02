import { Stars, SeasonRating } from './TitleRating'
import { DetailProgress, resumeCaption } from './ResumeShelf'
import { genreLabel, getLanguage, t } from './i18n'
import { mergeMovieDetails, movieUnavailable } from './movie-availability'
import { OpinionButtons } from './OpinionButtons'
import { MoviePoster } from './MoviePoster'
import { useEffect, useRef, useState } from 'react'
import { Bell, Bookmark, Check, ExternalLink, Clapperboard, Info, X } from './icons'
import type { CommunityRating, Movie, TomatoRating } from './types'
import './movie-details.css'
import freshTomato from './assets/rotten-tomatoes.svg'

const api = window.kadr
function Tomato({ score }: { score?: number }) {
  if (score !== undefined && score >= 60) return <img className="tomato-icon" src={freshTomato} alt="" />
  return score !== undefined && score < 60 ? <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#88b832" d="m15 1 4 8 9-4-2 10 6 6-10 1-4 10-5-8-11 2 5-10L1 9l10 1Z" /></svg> : <svg viewBox="0 0 32 32" aria-hidden="true"><path fill={score === undefined ? '#90979b' : '#fa3435'} d="M16 8C3-1-5 27 11 30c3 1 4-1 5-1s2 2 6 1C38 27 29-1 16 8Z"/><path fill={score === undefined ? '#737d78' : '#3b9e44'} d="m16 11-9-5 8 1-2-6 5 5 7-3-4 6 5 3-9-1-4 6Z"/></svg>
}

function useMovieInfo(initial:Movie,shareConfigured:boolean,sharePending:boolean) {
  const [movie, setMovie] = useState(initial)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, retry] = useState(0)
  const [tomato, setTomato] = useState<TomatoRating | null>(null)
  const [communityRating, setCommunityRating] = useState<CommunityRating | null>(null)
  const [ratingsBusy, setRatingsBusy] = useState(false)
  useEffect(() => {
    let alive = true; setLoading(true); setError('')
    api?.details(initial).then(m => { if (alive) setMovie(mergeMovieDetails(initial,m)) }).catch(e => { if (alive) setError(e.message) }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [initial.id, revision])
  useEffect(() => {
    let alive = true; setTomato(null)
    if (!movie.imdbId || (movie.premiereDate&&movie.premiereDate>new Date().toISOString().slice(0,10))) {setRatingsBusy(false);return}
    setRatingsBusy(true)
    api?.ratings(movie.imdbId, movie.type).then(r => { if (alive) setTomato(r) }).catch(() => {}).finally(() => { if (alive) setRatingsBusy(false) })
    return () => { alive = false }
  }, [movie.imdbId, movie.type, movie.premiereDate, revision])
  useEffect(() => {
    if (!shareConfigured || !api) return
    let alive = true
    const load = () => { void api.communityRating(movie.id).then(value => { if (alive) setCommunityRating(value) }).catch(() => {}) }
    load()
    window.addEventListener('online', load)
    return () => { alive = false; window.removeEventListener('online', load) }
  }, [movie.id, shareConfigured, sharePending])
  return {movie,loading,error,retry,tomato,communityRating,ratingsBusy}
}

export function PlaybackInfo({initial,close,score,community}:{
  initial:Movie;close:()=>void;score?:number;community:boolean
}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const {movie,loading,error,retry,tomato,communityRating}=useMovieInfo(initial,community,false)
  const en=getLanguage()==='en'
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  const facts=[movie.type==='series'?t('Сериал'):t('Фильм'),movie.year,movie.country,
    movie.runtime && t('{0} мин',movie.runtime),movie.age && movie.age+'+'].filter(Boolean)
  const ratings=[
    [t('Кинопоиск'),movie.rating?.toFixed(1)],
    ['IMDb',movie.imdbRating?.toFixed(1)],
    ['Rotten Tomatoes',tomato?.rating && tomato.rating.score+'%'],
    ['NOVA',communityRating?.average.toFixed(1)],
    [en?'Your rating':'Ваша оценка',score]
  ].filter(([,value])=>value!=null)
  return <dialog ref={dialog} className="playback-info" aria-labelledby="playback-info-title"
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <article>
      <button type="button" className="info-dismiss" aria-label={t('Закрыть')} onClick={close}><X size={17}/></button>
      <header>
        <div className="info-art"><MoviePoster movie={movie} decorative lazy={false}/></div>
        <div>
          <h2 id="playback-info-title">{movie.title}</h2>
          {movie.original && movie.original!==movie.title && <p>{movie.original}</p>}
          <p>{facts.join(' · ')}</p>
          <p>{movie.genres.map(genreLabel).join(' · ')}</p>
        </div>
      </header>
      {ratings.length>0 && <div className="info-ratings" aria-label={t('Рейтинги')}>
        {ratings.map(([name,value])=><span key={name}>{name} <b>{value}</b></span>)}
      </div>}
      <p className="info-plot">{movie.description || (loading?t('Загружаем описание…'):t('Описание пока не добавлено в источник.'))}</p>
      {error && <button type="button" className="text-button" onClick={()=>retry(n=>n+1)}>{t('Не удалось обновить сведения.')} {t('Повторить')}</button>}
      {(movie.directors||movie.actors) && <dl>
        {movie.directors && <><dt>{t('Режиссёр')}</dt><dd>{movie.directors}</dd></>}
        {movie.actors && <><dt>{t('В ролях')}</dt><dd>{movie.actors}</dd></>}
      </dl>}
    </article>
  </dialog>
}

export default function MovieDetails({ score, scoreMovie, initial, progress, saved, followed, busy, close, watch, favorite, follow, notify, taste, rate, shareConfigured, sharePending }: { score?:number; scoreMovie:(movie:Movie,value:number)=>void; initial: Movie; progress?: Movie; saved: boolean; followed: boolean; busy: boolean; close: () => void; watch: (m: Movie) => void; favorite: (m: Movie) => void; follow: (m: Movie) => void; notify: (s: string) => void; taste:import('./types').Taste;rate:(m:Movie,a:import('./types').FilmOpinion)=>void; shareConfigured: boolean; sharePending: boolean }) {
  const caption = resumeCaption(progress)
  const watchLabel = progress?.completed ? 'Смотреть снова' : caption ? 'Продолжить' : 'Смотреть'
  const dialog = useRef<HTMLElement>(null)
  const [showRatingInfo,setShowRatingInfo] = useState(false)
  const [trailerBusy, setTrailerBusy] = useState(false)
  useEffect(() => { dialog.current?.querySelector<HTMLElement>('h1')?.focus({preventScroll:true}) }, [])
  const {movie,loading,error,retry,tomato,communityRating,ratingsBusy}=useMovieInfo(initial,shareConfigured,sharePending)
  const openRating = (url: string) => api?.navigate('external-url', url).catch(e => notify(e.message))
  const trailer = async () => {
    setTrailerBusy(true)
    try { await api?.trailer(movie); close() } catch (e) { notify((e as Error).message) } finally { setTrailerBusy(false) }
  }
  const upcoming=Boolean(movie.premiereDate&&movie.premiereDate>new Date().toISOString().slice(0,10))
  const unavailable=movieUnavailable(movie)
  const premiere=movie.premiereDate?new Date(`${movie.premiereDate}T12:00:00`).toLocaleDateString(getLanguage(),{day:'numeric',month:'long',year:'numeric'}):''
  const actionLabel = unavailable ? followed ? t("Отслеживается") : upcoming ? t("Буду ждать") : t("Сообщить о появлении") : t(watchLabel)
  return <section ref={dialog} className="movie-detail movie-detail-page" aria-labelledby="movie-detail-title">
    <div className="movie-detail-grid">
      <div className="detail-poster-column">
        <div className="detail-art"><MoviePoster movie={movie} lazy={false}/></div>
        <OpinionButtons movie={movie} taste={taste} rate={rate}/>
        {movie.type==='series' ? <SeasonRating movie={{...movie,episodeWatch:progress?.episodeWatch,resumeEpisode:progress?.resumeEpisode}} overall={score} rate={n=>scoreMovie(movie,n)}/> : <Stars value={score} rate={n=>scoreMovie(movie,n)}/>}
      </div>
      <div className="detail-copy">
        <p className="detail-kicker">{[movie.type === 'series' ? t("Сериал") : t("Фильм"), upcoming?t("Премьера {0}", premiere):movie.year, movie.runtime && t("{0} мин", movie.runtime), movie.age && `${movie.age}+`].filter(Boolean).join(' · ')}</p>
        {initial.episodeMatch && <p className="detail-kicker">{initial.episodeMatch}</p>}
        <h1 id="movie-detail-title" tabIndex={-1}>{movie.title}</h1>
        {movie.original && movie.original !== movie.title && <p className="detail-original">{movie.original}</p>}
        {movie.genres.length > 0 && <ul className="detail-genres">{movie.genres.map(genre => <li key={genre}>{genreLabel(genre)}</li>)}</ul>}
        <div className="detail-controls">
          {!unavailable && <DetailProgress movie={progress} film={movie}/>}
          <div className="detail-main-actions">
            <button type="button" className="detail-watch" onClick={() => unavailable ? follow(movie) : watch(movie)} disabled={busy || (unavailable && followed)} aria-busy={busy} aria-label={busy ? (getLanguage() === "en" ? "Finding a player" : "Ищем плеер") : actionLabel}>
              {busy ? <i className="watch-spinner" aria-hidden="true"/> : unavailable ? <Bell size={20}/> : <svg className="detail-play-icon" viewBox="0 0 15 16" aria-hidden="true"><path d="M1 2Q1 0 3 1L14 7Q15.5 8 14 9L3 15Q1 16 1 14Z"/></svg>}
              <span className="detail-watch-copy" data-label={actionLabel} role={busy ? 'status' : undefined}>{busy ? (getLanguage() === "en" ? "Loading…" : "Ищем…") : actionLabel}</span>
            </button>
            <button type="button" className="detail-trailer" onClick={trailer} disabled={trailerBusy} aria-busy={trailerBusy}
              title={movie.trailer ? undefined : t("Трейлеры на Кинопоиске")}>
              {trailerBusy ? <i className="watch-spinner" aria-hidden="true"/> : <Clapperboard size={18}/>}
              {t("Трейлер")}{!movie.trailer && <ExternalLink size={14}/>}
            </button>
            <button title={saved ? t("Убрать из коллекции") : t("В коллекцию")} className={`detail-save ${saved ? 'saved' : ''}`} aria-label={saved ? t("Убрать из коллекции") : t("В коллекцию")} aria-pressed={saved} onClick={() => favorite(movie)}>{saved ? <Check size={21} /> : <Bookmark size={21} />}</button>
          </div>
        </div>
        <div className="movie-ratings" role="group" aria-label={t("Рейтинги")} aria-busy={ratingsBusy}>
          {movie.rating != null && <button className="movie-rating" onClick={() => openRating(`https://www.kinopoisk.ru/${movie.type}/${movie.id}/`)}>
            <span className="rating-provider">{t("Кинопоиск")}</span>
            <strong>{movie.rating.toFixed(1)}<small>/10</small></strong>
          </button>}
          {movie.imdbRating != null && <button className="movie-rating" disabled={!movie.imdbId} onClick={() => openRating(`https://www.imdb.com/title/${movie.imdbId}/`)}>
            <span className="imdb-rating-logo">IMDb</span>
            <strong>{movie.imdbRating.toFixed(1)}<small>/10</small></strong>
          </button>}
          {tomato?.rating && <>
            <button className="movie-rating tomato-rating" disabled={!tomato.url} onClick={() => tomato.url && openRating(tomato.url)}>
              <Tomato score={tomato.rating.score}/><span className="rating-provider">Rotten Tomatoes</span>
              <strong>{tomato.rating.score}%</strong>
            </button>
            <button type="button" className="rating-info" aria-expanded={showRatingInfo} aria-controls="rating-details"
              aria-label={t("Tomatometer — доля положительных рецензий критиков")} onClick={()=>setShowRatingInfo(value=>!value)}><Info size={17}/></button>
          </>}
          {communityRating && <div className="movie-rating">
            <span className="rating-provider">{t('Оценок NOVA · {0}', communityRating.count)}</span>
            <strong>{communityRating.average.toFixed(1)}<small>/10</small></strong>
          </div>}
        </div>
        {tomato?.rating && <div hidden={!showRatingInfo} id="rating-details" className="detail-rating-note">
          {t("Tomatometer — доля положительных рецензий критиков")}.
          {tomato.rating.source === 'Wikidata' && <div>{t("Rotten Tomatoes · данные Wikidata на {0}", new Date(tomato.rating.checkedAt).toLocaleDateString(getLanguage()))}</div>}
        </div>}
        <section className="detail-synopsis" aria-label={t("Описание")}><h2>{movie.type === 'series' ? t('О сериале') : t('О фильме')}</h2><p>{movie.description || (loading ? t("Загружаем описание…") : t("Описание пока не добавлено в источник."))}</p></section>
        {(movie.directors || movie.actors || movie.country) && <dl className="detail-credits">{movie.directors && <><dt>{t("Режиссёр")}</dt><dd>{movie.directors}</dd></>}{movie.actors && <><dt>{t("В ролях")}</dt><dd>{movie.actors}</dd></>}{movie.country && <><dt>{t("Страна")}</dt><dd>{movie.country}</dd></>}</dl>}
        {error && <p className="detail-load-error" role="alert">{t("Не удалось обновить сведения.")}<button className="text-button" onClick={() => retry(v => v + 1)}>{t("Повторить")}</button></p>}
        <div className="detail-links">
          {!unavailable&&<button className="text-button" data-icon="Bell" disabled={followed} onClick={() => follow(movie)}><Bell size={17} />{followed ? t("Вы ждёте этот релиз") : t("Сообщить о появлении")}</button>}
          {(!movie.vibixId || movie.id < 900_000_000_000) && <button className="text-button" onClick={() => openRating(`https://www.kinopoisk.ru/${movie.type}/${movie.id}/`)}>{t("На Кинопоиске")}<ExternalLink size={14} /></button>}
        </div>
      </div>
    </div>
  </section>
}
