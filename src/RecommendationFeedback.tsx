import { useCallback, useEffect, useRef, useState } from 'react'
import { Ellipsis, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import { accountKey } from './accountStorage'
import { useLanguage } from './i18n'
import type { Movie } from './types'
import { type RecommendationVote } from './viewerPreferences'
import './recommendation-feedback.css'

function readVotes(key: string): RecommendationVote[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(rows)) return []
    return rows.filter(row => Number.isSafeInteger(row?.id) && [1,-1].includes(row.value) &&
      Array.isArray(row.genres) && row.genres.every((g:unknown)=>typeof g==='string'))
  } catch { return [] }
}

// Keep the current row stable while the viewer is giving feedback.
export function useRecommendationFeedback(visible:boolean) {
  const key = accountKey('nova.recommendation-votes.v1')
  const [profile,setProfile] = useState(()=>readVotes(key))

  const [savedVotes,setSavedVotes]=useState(profile)
  const pending = useRef(profile)
  const apply = useCallback(()=>setProfile(pending.current),[])
  useEffect(()=>{ apply() },[visible,apply])
  const [controls] = useState(()=>({
    get: (id:number)=>pending.current.find(row=>row.id===id)?.value,
    save: (movie:Movie,value:1|-1|undefined)=>{
      const next = pending.current.filter(row=>row.id!==movie.id)
      if (value) next.unshift({id:movie.id, genres:movie.genres, value, type:movie.type, country:movie.country})

      pending.current = next
      try { localStorage.setItem(key,JSON.stringify(next)); setSavedVotes(next); return true }
      catch { return false }
    }
  }))
  return {profile,controls,apply,savedVotes}
}

export type FeedbackControls = ReturnType<typeof useRecommendationFeedback>['controls']

export function RecommendationFeedback({movie,controls,compact=false}:{movie:Movie;controls:FeedbackControls;compact?:boolean}) {
  const [open,setOpen]=useState(false)
  const toggle=useRef<HTMLButtonElement>(null)
  const en = useLanguage()==='en'
  const [vote,setVote] = useState(()=>controls.get(movie.id))
  const [saved,setSaved] = useState(true)
  const question = en ? 'Good recommendation?' : 'Подходит вам?'
  const more = en ? 'More like this' : 'Больше похожего'
  const less = en ? 'Less like this' : 'Меньше похожего'
  const status = !saved ? (en?'This session only':'Только на этот сеанс') :
    vote===1 ? more : vote===-1 ? less : question
  const Indicator=open ? X : vote===1 ? ThumbsUp : vote===-1 ? ThumbsDown : Ellipsis
  return <div className="pick-vote" role="group" aria-label={movie.title+' · '+question} data-open={open}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)}}
    onKeyDown={event=>{
      if(event.key==='Escape' && open){event.stopPropagation();setOpen(false);toggle.current?.focus()}
    }}>
    <span className="vote-status" aria-live="polite">{status}</span>
    {compact && <button className="vote-toggle" ref={toggle} type="button" aria-expanded={open}
      aria-label={question+' · '+movie.title} onClick={()=>setOpen(!open)}>
      <Indicator size={17} fill={vote && !open?'currentColor':'none'}/>
    </button>}
    {(!compact || open) && ([1,-1] as const).map(value=>{
      const Icon=value===1 ? ThumbsUp : ThumbsDown
      const pressed=vote===value
      const action=pressed ? (en?'Undo feedback':'Отменить ответ') : value===1 ? more : less
      return <button type="button" key={value} title={action} aria-label={action+' · '+movie.title}
        aria-pressed={pressed} onClick={()=>{
          const next=pressed ? undefined : value
          setSaved(controls.save(movie,next))
          setVote(next)
          if(compact){setOpen(false);toggle.current?.focus()}
        }}><Icon aria-hidden size={15} strokeWidth={1.8} fill={pressed?'currentColor':'none'}/></button>
    })}
  </div>
}
