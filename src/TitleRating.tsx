import { useState } from 'react'
import { Star, X } from 'lucide-react'
import { useLanguage } from './i18n'
import { accountKey } from './accountStorage'
import { episodeCount } from './taste'
import type { Movie, TitleScore } from './types'
import './title-rating.css'

export function Stars({value=0,rate,large=false}:{value?:number;rate:(n:number)=>void;large?:boolean}) {
  const [hover,setHover]=useState(0)
  const en=useLanguage()==='en'
  const n=hover||value
  const caption=n>=9?(en?'Excellent':'Отлично'):n>=7?(en?'Good':'Хорошо'):n>=5?(en?'Okay':'Нормально'):(en?'Not for me':'Не моё')
  return <div className="nova-stars" data-large={large} data-tone={!n?'none':n>=7?'high':n>=5?'mid':'low'}>
    <output aria-live="polite">{n ? <><b>{n}</b>{caption}</> : (en?'Rate this title':'Ваша оценка')}</output>
    <div role="group" aria-label={en?'Rate from 1 to 10':'Оценка от 1 до 10'} onMouseLeave={()=>setHover(0)} onBlur={()=>setHover(0)}>
      {Array.from({length:10},(_,i)=>i+1).map(v=><button type="button" key={v} aria-pressed={value===v}
        aria-label={v+(en?' out of 10':' из 10')} data-lit={v<=n}
        onMouseEnter={()=>setHover(v)} onFocus={()=>setHover(v)} onClick={()=>rate(v)}>
        <Star size={18} strokeWidth={1.6} fill={v<=n?'currentColor':'none'}/>
      </button>)}
    </div>
  </div>
}

export function RateLater({history,scores,rate}:{history:Movie[];scores:Record<number,TitleScore>;rate:(movie:Movie,n:number)=>void}) {
  const en=useLanguage()==='en'
  const key=accountKey('nova.skipped-ratings')
  const [skipped,skip]=useState<number[]>(()=>{
    try { const ids=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(ids)?ids:[] } catch {return []}
  })
  const [closed,close]=useState(false)
  const movie=history.find(m=>{
    if(scores[m.id]||skipped.includes(m.id))return false
    if(m.completed)return true
    if(m.type==='series')return episodeCount(m)>=2 || (m.watchedSeconds||0)>=3600
    const duration=m.watchedDuration||0
    const watched=m.watchedRanges?.length ? m.watchedRanges.reduce((sum,[a,b])=>sum+b-a,0) : m.watchedSeconds||0
    return duration>600 && watched>=duration*.75
  })
  if(!movie||closed)return null
  return <section className="rate-later">
    <header><strong>{movie.title}</strong>
      <button type="button" aria-label={en?'Dismiss':'Скрыть напоминание'} onClick={()=>{
        const ids=[movie.id,...skipped].slice(0,100)
        skip(ids); close(true)
        try{localStorage.setItem(key,JSON.stringify(ids))}catch{}
      }}><X size={15}/></button>
    </header>
    <Stars rate={n=>{rate(movie,n);close(true)}}/>
  </section>
}

function seasonKey(id:number) { return accountKey('nova.seasons.'+id) }
export function seasonVotes(id:number):Record<number,number> {
  try {
    const rows=JSON.parse(localStorage.getItem(seasonKey(id))||'{}')
    return Object.fromEntries(Object.entries(rows).filter(([s,v])=>Number(s)>0 && Number.isInteger(+s) && typeof v==='number' && Number.isInteger(v) && v>=1 && v<=10)) as Record<number,number>
  } catch { return {} }
}

export function SeasonRating({movie,season,overall,final=false,large=false,rate,done}:{
  movie:Movie;season?:number;overall?:number;final?:boolean;large?:boolean;rate:(value:number)=>void;done?:()=>void
}) {
  const en=useLanguage()==='en'
  const [votes,setVotes]=useState(()=>seasonVotes(movie.id))
  const [selected,select]=useState(season && !votes[season] ? season : 0)
  const [failed,setFailed]=useState(false)
  const options=season ? [season] : [...new Set([
    ...Object.keys(votes).map(Number), ...Object.keys(movie.episodeWatch||{}).map(key=>Number(key.split(':')[0])),
    ...Array.from({length:Math.min(100,movie.seasons||movie.resumeEpisode?.season||0)},(_,i)=>i+1)
  ])].sort((a,b)=>a-b)
  const title=(n:number)=>n ? (en?'Season ':'Сезон ')+n : (en?'Entire series':'Весь сериал')
  return <div className="season-score">
    {options.length>0 && (!season || final) && <select aria-label={en?'Rate':'Что оценить'} value={selected}
      onChange={e=>{select(Number(e.target.value));setFailed(false)}}>
      <option value={0}>{title(0)}</option>
      {options.map(n=><option key={n} value={n}>{title(n)}{votes[n]?' · '+votes[n]+'/10':''}</option>)}
    </select>}
    <Stars key={selected} large={large} value={selected?votes[selected]:overall} rate={value=>{
      if(!selected){rate(value);return}
      const next={...seasonVotes(movie.id),[selected]:value}
      try {localStorage.setItem(seasonKey(movie.id),JSON.stringify(next))}
      catch {setFailed(true);return}
      setVotes(next);setFailed(false);done?.()
    }}/>
    {failed && <small role="alert">{en?'Could not save rating':'Не удалось сохранить оценку'}</small>}
  </div>
}
