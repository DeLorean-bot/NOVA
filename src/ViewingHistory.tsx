import { useMemo, useState } from 'react'
import type { Movie } from './types'
import './viewing-history.css'

const key = 'nova.hideCompleted'

export function useViewingHistory(history: Movie[]) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === '1')
  const completed = useMemo(() => new Set(history.filter(m => m.completed).map(m => m.id)), [history])
  const excluded = useMemo(() => hidden ? completed : new Set<number>(), [hidden, completed])
  const toggle = () => {
    localStorage.setItem(key, hidden ? '0' : '1')
    setHidden(!hidden)
  }
  return { history, completed, excluded, hidden, toggle }
}

export function ViewingHistory({ data, english }: { data: ReturnType<typeof useViewingHistory>; english: boolean }) {
  const { history, completed, hidden, toggle } = data
  const minutes = Math.floor(history.reduce((total, movie) => total + Math.max(0, movie.watchedSeconds || 0), 0) / 60)
  const time = english ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`
  return <section className="viewing-summary">
    <h2>{english ? 'From your history' : 'По вашей истории'}</h2>
    <dl>
      <div><dt>{english ? 'Watch time' : 'Время просмотра'}</dt><dd>{time}</dd></div>
      <div><dt>{english ? 'Finished' : 'Досмотрено'}</dt><dd>{completed.size}</dd></div>
    </dl>
    <button type="button" role="switch" aria-checked={hidden} onClick={toggle}>
      {english ? 'Hide finished titles in the catalog' : 'Скрывать просмотренное в каталоге'}
      <span aria-hidden="true"/>
    </button>
  </section>
}
