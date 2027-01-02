import { Stars, SeasonRating } from './TitleRating'
import { Maximize2, Star, Bookmark, Check, Clapperboard, Play, X, LoaderCircle } from 'lucide-react'
import { useLanguage } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { t } from './i18n'
import { MoviePoster } from './MoviePoster'
import type { Movie } from './types'
import './watch-finale.css'

export function WatchFinale({ more, reject, season, final, mini, showMini, movie, next, still, score, saved, busy, suspended, rate, favorite, watch, close }: {
  more?:React.ReactNode; reject?:()=>void; season?:number; final?:boolean; mini:boolean; showMini:(show:boolean)=>void; movie: Movie; next?: Movie; still?: string | null; score?: number; saved: boolean; busy: boolean; suspended: boolean;
  rate: (value: number) => void; favorite: (movie: Movie) => void; watch: (movie: Movie) => void; close: () => void;
}) {
  const slot = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const ratingHeading = useRef<HTMLHeadingElement>(null)
  const rateButton = useRef<HTMLButtonElement>(null)
  const en=useLanguage()==='en'
  const [ratingOpen, setRatingOpen] = useState(!!season || !score)
  const [submitted, setSubmitted] = useState<number | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [unavailableArt, setUnavailableArt] = useState<string[]>([])
  const request = useRef(0)
  const hideTrailer = suspended || ratingOpen
  useEffect(()=>showMini(ratingOpen),[showMini,ratingOpen])

  useEffect(() => { if (ratingOpen) ratingHeading.current?.focus() }, [ratingOpen])
  useEffect(() => {
    if (!ratingOpen || submitted === null || submitted !== score) return
    const timer = setTimeout(() => { setRatingOpen(false); setSubmitted(null); requestAnimationFrame(() => rateButton.current?.focus()) }, 700)
    return () => clearTimeout(timer)
  }, [ratingOpen, submitted, score])

  useEffect(() => {
    if (!ratingHeading.current) heading.current?.focus()
    return () => {
      if (!request.current) return
      request.current++
      void window.kadr?.trailerPreview(null).catch(() => {})
    }
  }, [])

  useEffect(() => {
    const node = slot.current
    if (!node || !preview) return
    const sync = () => {
      const { x, y, width, height } = node.getBoundingClientRect()
      void window.kadr?.trailerPreviewBounds(preview, { x, y, width: hideTrailer ? 0 : width, height: hideTrailer ? 0 : height }).catch(() => {})
    }
    const observer = new ResizeObserver(sync)
    observer.observe(node)
    window.addEventListener('resize', sync)
    window.addEventListener('scroll', sync, true)
    sync()
    return () => { observer.disconnect(); window.removeEventListener('resize', sync); window.removeEventListener('scroll', sync, true) }
  }, [preview, hideTrailer])

  const openTrailer = async () => {
    if (loading || !next || !slot.current || !window.kadr) return
    const id = ++request.current
    setError(''); setLoading(true)
    const { x, y, width, height } = slot.current.getBoundingClientRect()
    try {
      const opened = await window.kadr.trailerPreview(next, { x, y, width, height })
      if (id === request.current) setPreview(opened)
    } catch (error) {
      if (id === request.current) setError((error as Error).message)
    } finally {
      if (id === request.current) setLoading(false)
    }
  }
  const closeTrailer = () => {
    request.current++
    setPreview(null)
    void window.kadr?.trailerPreview(null).catch(() => {})
  }
  const closeRating = () => { if(season && !final){close();return} setRatingOpen(false); setSubmitted(null); requestAnimationFrame(() => rateButton.current?.focus()) }
  const backdrop = [next?.cover, still, movie.cover, next?.poster, movie.poster].find(src => src && !unavailableArt.includes(src))
  return <section className="watch-finale" aria-label={t('После просмотра')} onKeyDown={event => {
    if (event.key !== 'Escape' || suspended) return
    event.stopPropagation()
    if (ratingOpen) close()
    else if (preview) closeTrailer()
    else close()
  }}>
    {backdrop && <img className="finale-backdrop" src={backdrop} alt="" onError={() => setUnavailableArt(art => [...art, backdrop])} />}
    <div className="finale-stage" inert={ratingOpen}>
      <button type="button" className="finale-control finale-dismiss" title={t('Вернуться к плееру')} aria-label={t('Вернуться к плееру')} onClick={close}><X size={20}/></button>
      {next && <div className="finale-trailer" data-preview={Boolean(preview || loading)} ref={slot} aria-label={t('Трейлер')} />}
      {!ratingOpen && !preview && !loading && more}
      <div className="finale-dock">
        <div className="finale-next">
          {next && <p className="finale-kicker">{[t('Смотреть дальше'), next.year].filter(Boolean).join(' · ')}</p>}
          <h1 tabIndex={-1} ref={heading}>{next?.title ?? movie.title}</h1>
          {next && <>
            {error && <p className="finale-error" role="status">{error}</p>}
            <div className="finale-actions">
              <button className="finale-control finale-play" aria-busy={busy} type="button" disabled={busy} onClick={() => watch(next)}>{busy ? <LoaderCircle className="finale-spinner" size={18}/> : <Play size={17} fill="currentColor"/>}{t('Смотреть')}</button>
              <button className="finale-control finale-preview" type="button" aria-busy={loading} disabled={loading} onClick={preview ? closeTrailer : () => void openTrailer()}>
                {loading ? <LoaderCircle className="finale-spinner" size={18}/> : preview ? <X size={18}/> : <Clapperboard size={18}/>}{t(preview ? 'Закрыть трейлер' : loading ? 'Загружаем трейлер…' : 'Смотреть трейлер')}
              </button>
              <button className="finale-control finale-bookmark" title={t(saved ? 'В коллекции' : 'Буду смотреть')} type="button" aria-pressed={saved} aria-label={t(saved ? 'В коллекции' : 'Буду смотреть')} onClick={() => favorite(next)}>{saved ? <Check size={18}/> : <Bookmark size={18}/>}</button>
            </div>
          </>}
        </div>
        <button type="button" className="finale-control finale-rating" ref={rateButton} aria-label={movie.title+' · '+(score ? t('Ваша оценка · {0} из 10',score) : t('Оцените просмотр'))}
          onClick={() => { setRatingOpen(true) }}>
          <span className="finale-poster"><MoviePoster movie={movie} lazy={false} decorative /></span>
          <span className="finale-rating-copy">
            <strong>{movie.title}</strong>
            <span>{score ? t('Ваша оценка · {0} из 10', score) : t('Оцените просмотр')}</span>
          </span>
          <Star className="finale-rating-star" size={18} aria-hidden="true" fill={score?'currentColor':'none'}/>
        </button>
      </div>
    </div>
    {ratingOpen && <div className="credits-vote" role="dialog" aria-modal="true" aria-labelledby="credits-title">
      <button type="button" className="credits-close" aria-label={t('Вернуться к плееру')} onClick={close}><X size={20}/></button>
      <div className="credits-main">
        <p>{movie.title}</p>
        <h2 id="credits-title" tabIndex={-1} ref={ratingHeading}>{season && !final ? (en?'Rate season ':'Оцените сезон ')+season : movie.type==='series' ? (en?'Rate the series':'Оцените сериал') : (en?'Rate the film':'Оцените фильм')}</h2>
        {season ? <SeasonRating key={season} movie={movie} season={season} final={final} large overall={score} rate={value=>{setSubmitted(value);rate(value)}} done={closeRating}/> : <Stars large value={score} rate={value=>{setSubmitted(value);rate(value)}}/>}
        <button type="button" className="credits-skip" onClick={closeRating}>{en?'Later':'Позже'}</button>
        {reject && <button type="button" className="credits-skip credits-reject" onClick={reject}>{en?'Not credits yet':'Ещё не титры'}</button>}
      </div>
      {mini && <button className="credits-expand" onClick={close}><Maximize2 size={15}/>{en?'Expand player':'Развернуть плеер'}</button>}
    </div>}
  </section>
}
