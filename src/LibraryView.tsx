import {useEffect,useRef,useState} from 'react'
import {Bookmark,History,Star,CalendarDays,Timer,Play,Search,X,Check,Trash2} from 'lucide-react'
import {Channels} from './Channels'
import {getLanguage} from './i18n'
import {MoviePoster} from './MoviePoster'
import {ResumeLine,remainingCaption,resumeCaption} from './ResumeShelf'
import type {Movie} from './types'
import './library-view.css'

export type Destination='favorites'|'history'|'time'|'calendar'
export function LibraryRail({active,change,taste,saved,recent}:{active:Destination;change:(dest:Destination)=>void;taste:()=>void;saved:number;recent:number}){
  const en=getLanguage()==='en'
  const item=(id:Destination,Icon:typeof Bookmark,name:string,count?:number)=>
    <button type="button" aria-current={id===active?'page':undefined} onClick={()=>change(id)}>
      <Icon size={18}/>{name}{!!count&&<small>{count}</small>}
    </button>
  const label=en?'Library':'Медиатека'
  return <nav className="library-rail" aria-label={label}>
    <h2>{label}</h2>
    {item('favorites',Bookmark,en?'Collection':'Коллекция',saved)}
    {item('history',History,en?'Recently played':'Недавнее',recent)}
    <button type="button" onClick={taste}><Star size={18}/>{en?'My ratings':'Мои оценки'}</button>
    <hr/>
    {item('time',Timer,en?'By duration':'По времени')}
    {item('calendar',CalendarDays,en?'Episode calendar':'Календарь серий')}
    <Channels rail/>
  </nav>
}

export function FindInLibrary({value,change,recent}:{value:string;change:(v:string)=>void;recent:boolean}){
  const en=getLanguage()==='en'
  const input=useRef<HTMLInputElement>(null)
  const name=recent?(en?'Search history':'Искать в истории'):(en?'Search collection':'Искать в коллекции')
  return <label className="library-find">
    <Search size={16}/><input ref={input} aria-label={name} placeholder={name} value={value} maxLength={100}
      onChange={e=>change(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'&&value){e.stopPropagation();change('')}}}/>
    {value&&<button type="button" aria-label={en?'Clear query':'Сбросить запрос'} onClick={()=>{change('');input.current?.focus()}}><X size={15}/></button>}
  </label>
}

function stamp(movie:Movie){
  return Math.max(Date.parse(movie.openedAt||'')||0,Date.parse(movie.lastWatchedAt||'')||0)
}
export function RecentList({movies,open,play,busy,searching,clear}:{
  movies:Movie[];open:(movie:Movie)=>void;play:(movie:Movie)=>void;busy:number|null;searching:boolean;clear:()=>void
}){
  const en=getLanguage()==='en'
  const [confirm,ask]=useState(false)
  useEffect(()=>{if(!confirm)return;const timer=setTimeout(()=>ask(false),7000);return()=>clearTimeout(timer)},[confirm])
  const today=new Date()
  today.setHours(0,0,0,0)
  const yesterday=new Date(today)
  yesterday.setDate(yesterday.getDate()-1)
  const date=new Intl.DateTimeFormat(en?'en':'ru',{day:'numeric',month:'long',year:'numeric'})
  const clock=new Intl.DateTimeFormat(en?'en':'ru',{hour:'2-digit',minute:'2-digit',hour12:false})
  const groups=new Map<string,Movie[]>()
  for(const m of searching?movies:[...movies].sort((a,b)=>stamp(b)-stamp(a))){
    const time=stamp(m)
    const day=searching?(en?'Matches':'Найдено'):time>=+today?(en?'Today':'Сегодня'):time>=+yesterday?(en?'Yesterday':'Вчера'):time?date.format(time):(en?'Earlier':'Ранее')
    if(!groups.has(day))groups.set(day,[])
    groups.get(day)!.push(m)
  }
  return <div className="recent-list">
    {[...groups].map(([day,items])=><section key={day}>
      <h2>{day}</h2>
      {items.map(m=>{
        const started=!m.completed&&(m.resumePosition||0)>5
        const action=m.completed?(en?'Replay':'Снова'):started?(en?'Resume':'Продолжить'):(en?'Play':'Смотреть')
        const when=stamp(m)
        const description=[m.type==='series'?(en?'Series':'Сериал'):(en?'Film':'Фильм'),m.year,when&&(searching?date.format(when):clock.format(when))].filter(Boolean).join(' · ')
        return <article key={m.id} className="recent-entry">
          <button type="button" className="recent-details" onClick={()=>open(m)}>
            <span className="recent-art"><MoviePoster movie={m} thumbnail decorative/></span>
            <span className="recent-copy">
              <b>{m.title}</b>
              <small>{description}</small>
              {m.completed?<span className="recent-status"><Check size={14}/>{en?'Watched':'Просмотрено'}</span>:
                started&&<><span className="recent-status">{[resumeCaption(m),remainingCaption(m)].filter(Boolean).join(' · ')}</span><ResumeLine movie={m}/></>}
            </span>
          </button>
          <button type="button" className="recent-play" disabled={busy!==null} aria-label={action+' · '+m.title} onClick={()=>play(m)}>
            <Play fill="currentColor" size={14}/>{action}
          </button>
        </article>
      })}
    </section>)}
    {!searching&&<div className="history-clear">
      {confirm?<><button type="button" onClick={()=>ask(false)}>{en?'Cancel':'Отмена'}</button>
        <button type="button" onClick={()=>{ask(false);clear()}}>{en?'Delete all watch history':'Удалить всю историю просмотров'}</button></>:
        <button type="button" onClick={()=>ask(true)}><Trash2 size={14}/>{en?'Clear history':'Очистить историю'}</button>}
    </div>}
  </div>
}
