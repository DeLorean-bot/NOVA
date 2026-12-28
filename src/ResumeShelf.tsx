import { useState } from 'react'
import { getLanguage, t } from './i18n'
import { MoviePoster } from './MoviePoster'
import type { Movie } from './types'
import './resume-shelf.css'

export function resumeCaption(movie?: Movie) {
  if (!movie || movie.completed) return ''
  const episode = movie.type === 'series' ? movie.resumeEpisode : undefined
  const fallback = movie.openedAt ? movie.resumeSource || t('Открыть плеер') : ''
  if (movie.type === 'series' && !episode) return fallback
  const seconds = Math.floor(movie.resumePosition || 0)
  const time = seconds > 5 && seconds <= 200000
    ? [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .slice(seconds >= 3600 ? 0 : 1).map(n => String(n).padStart(2, '0')).join(':')
    : ''
  return [episode && t('Сезон {0} · Серия {1}', episode.season, episode.episode), time].filter(Boolean).join(' · ') || fallback
}

function timeline(movie: Movie) {
  const duration = movie.watchedDuration || (movie.type === 'film' && movie.runtime ? movie.runtime * 60 : 0)
  const time = movie.resumePosition || 0
  if (movie.completed || (movie.type === 'series' && !movie.resumeEpisode) || !Number.isFinite(time) || time <= 5 || time > 200000 || !Number.isFinite(duration) || duration <= time) return null
  return { time, duration }
}

export function remainingCaption(movie: Movie) {
  const values = timeline(movie)
  return values ? t('Осталось {0} мин', Math.ceil((values.duration - values.time) / 60)) : ''
}

export function ResumeLine({ movie }: { movie: Movie }) {
  return <TimelineLine values={timeline(movie)}/>
}

function TimelineLine({ values }: { values: ReturnType<typeof timeline> }) {
  if (!values) return null
  const { time, duration } = values
  return <span className="resume-line" aria-hidden="true"><span style={{ width: time / duration * 100 + '%' }}/></span>
}

export function DetailProgress({ movie }: { movie?: Movie }) {
  const caption = resumeCaption(movie)
  if (!movie || !caption) return null
  const values = timeline(movie)
  return <div className="detail-progress">
    <div><span>{caption}</span>
      {values && <span>{t('Осталось {0} мин', Math.ceil((values.duration - values.time) / 60))}</span>}
    </div>
    <TimelineLine values={values}/>
  </div>
}

const hiddenKey = 'nova.hiddenResume'
const stamp = (movie: Movie) => [movie.id, movie.lastWatchedAt || movie.openedAt, movie.resumeEpisode?.season, movie.resumeEpisode?.episode, movie.resumePosition].join('/')
function readHidden(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(hiddenKey) || '[]')
    if (Array.isArray(ids)) return ids.filter(id => typeof id === 'string').slice(0, 80)
  } catch { /* Local preferences may be unavailable. */ }
  return []
}

export function resumableMovies(history: Movie[], hidden = readHidden()) {
  return history.filter(movie => !hidden.includes(stamp(movie)) && resumeCaption(movie))
}

export function ResumeShelf({ history, watch, busy }: { history: Movie[]; watch: (movie: Movie) => void; busy?: number | null }) {
  const [hidden, setHidden] = useState(readHidden)
  const entries = resumableMovies(history, hidden)
  if (!entries.length) return null
  const heading = t('Продолжить просмотр')
  const hide = (movie: Movie) => {
    const next = [stamp(movie), ...hidden.filter(id => !id.startsWith(movie.id + '/'))].slice(0, 80)
    setHidden(next)
    try { localStorage.setItem(hiddenKey, JSON.stringify(next)) } catch { /* Still hidden until remount. */ }
  }
  return <section className="resume-shelf" aria-label={heading}>
    <h2>{heading}</h2>
    <div className="resume-strip">
      {entries.map(movie => {
        const name = getLanguage() === 'en' && movie.original ? movie.original : movie.title
        return <div key={movie.id} className="resume-entry">
          <button type="button" className="resume-open" disabled={busy != null} aria-busy={busy === movie.id}
            onClick={() => watch(movie)}>
            <span className="resume-art"><MoviePoster movie={movie} decorative/></span>
            <span className="resume-caption">
              <strong>{name}</strong>
              <small>{resumeCaption(movie)}</small>
              <ResumeLine movie={movie}/>
            </span>
            <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3.8Q5 2 6.7 3L17 9Q18.6 10 17 11L6.7 17Q5 18 5 16.2Z"/></svg>
          </button>
          <button type="button" className="resume-hide" onClick={() => hide(movie)}
            aria-label={getLanguage() === 'en' ? 'Hide from Continue Watching · ' + name : 'Скрыть из продолжения просмотра · ' + name}>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M5 15 15 5"/></svg>
          </button>
        </div>
      })}
    </div>
  </section>
}
