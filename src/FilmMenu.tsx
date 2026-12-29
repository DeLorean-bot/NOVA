import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CheckCircle2, Bookmark, EyeOff, RotateCcw, ThumbsDown, ThumbsUp, Info } from 'lucide-react'
import type { AppState, FilmOpinion, Movie } from './types'
import { t, useLanguage } from './i18n'
import { Stars } from './TitleRating'

type Target={movie:Movie;x:number;y:number}
export function showFilmMenu(movie:Movie,element:HTMLElement,x?:number,y?:number) {
  const rect=element.getBoundingClientRect()
  window.dispatchEvent(new CustomEvent('nova:movie-menu',{detail:{movie,x:x??rect.left+12,y:y??rect.top+20}}))
}

export function FilmMenu({state,details,save,rate,score}:{
  state:AppState;details:(m:Movie)=>void;save:(m:Movie)=>void
  rate:(m:Movie,a:FilmOpinion)=>void; score:(m:Movie,n:number)=>void
}) {
  const en=useLanguage()==='en'
  const ref=useRef<HTMLDialogElement>(null)
  const [target,setTarget]=useState<Target>()
  useEffect(()=>{
    const open=(event:Event)=>setTarget((event as CustomEvent<Target>).detail)
    window.addEventListener('nova:movie-menu',open)
    return ()=>window.removeEventListener('nova:movie-menu',open)
  },[])
  useLayoutEffect(()=>{
    const el=ref.current
    if(!target||!el)return
    el.showModal()
    el.style.left=Math.max(8,Math.min(target.x,innerWidth-el.offsetWidth-8))+'px'
    el.style.top=Math.max(8,Math.min(target.y,innerHeight-el.offsetHeight-8))+'px'
    const close=()=>el.close()
    window.addEventListener('resize',close)
    window.addEventListener('blur',close)
    return ()=>{ window.removeEventListener('resize',close);window.removeEventListener('blur',close) }
  },[target])
  if(!target)return null
  const {movie}=target
  const has=(list:Movie[])=>list.some(m=>m.id===movie.id)
  const saved=has(state.favorites)
  const history=state.history.find(m=>m.id===movie.id)
  const opinions=[
    ['like','liked',ThumbsUp,t('Нравится')],
    ['dislike','disliked',ThumbsDown,t('Не нравится')],
    ['hide','hidden',EyeOff,t('Больше не предлагать')]
  ] as const
  return <dialog className="film-pop" ref={ref} aria-label={movie.title} onClose={()=>setTarget(undefined)}
    onClick={e=>{if(e.target===e.currentTarget)ref.current?.close()}}
    onKeyDown={e=>{
      e.stopPropagation()
      if(!['ArrowDown','ArrowUp','ArrowRight','ArrowLeft'].includes(e.key)) return
      e.preventDefault()
      const buttons=Array.from(e.currentTarget.querySelectorAll('button'))
      const step=['ArrowDown','ArrowRight'].includes(e.key)?1:-1
      buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement)+step+buttons.length)%buttons.length]?.focus()
    }}>
    <div onClick={e=>{if((e.target as Element).closest('button'))ref.current?.close()}}>
      <button className="pop-action" onClick={()=>details(movie)}><Info size={16}/><strong>{movie.title}</strong></button>
      <button className="pop-action" aria-pressed={saved} onClick={()=>save(movie)}><Bookmark size={16}/>{t(saved?'Убрать из коллекции':'В коллекцию')}</button>
      {history && <button className="pop-action" onClick={()=>void window.kadr?.markWatched(movie.id,!history.completed)}>
        <CheckCircle2 size={16}/>{history.completed?(en?'Return to Continue watching':'Вернуть в «Продолжить»'):(en?'Mark as watched':'Уже просмотрено')}
      </button>}
      <Stars value={state.scores[movie.id]?.value} rate={n=>score(movie,n)}/>
      {opinions.map(([action,key,Icon,label])=><button className="pop-action" key={key} aria-pressed={has(state.taste[key])}
        onClick={()=>rate(movie,action)}><Icon size={16}/>{label}</button>)}
      {opinions.some(([,key])=>has(state.taste[key]))&&<button className="pop-action" onClick={()=>rate(movie,'reset')}><RotateCcw size={16}/>{t('Сбросить предпочтение')}</button>}
    </div>
  </dialog>
}
