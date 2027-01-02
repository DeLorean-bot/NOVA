import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { moodIntent } from './mood'
import './search-help.css'

type Props = {
  english: boolean
  query: string
  replace: (query: string) => void
  showAll?: () => void
}

const ideas = [
  ['Мне грустно, хочу что-то доброе','Feeling sad, need a lift'],
  ['Мне одиноко, хочу кино о дружбе','Feeling lonely, a film about friends'],
  ['С друзьями хотим посмеяться','With friends, looking for laughs'],
  ['Хочу загадку до самого финала','Looking for suspense until the end'],
  ['Играл в Киберпанк, хочу такой мир','Played Cyberpunk, want that world'],
  ['После работы хочу отдохнуть','Relax after work'],
  ['Хочу поплакать под хорошее кино','I want to cry tonight'],
  ['Смотрим вдвоём в дождливый вечер','A rainy date night'],
  ['Хочу вдохновиться и начать заново','Looking for inspiration to start over'],
  ['Скучно, хочу погони и драйв','Looking for action and adrenaline'],
  ['Что посмотреть всей семьёй?','Something for a family night'],
  ['Хочу в космос на пару часов','Looking for space travel']
]
const still=()=>document.documentElement.dataset.motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches
export function SearchHint({english}:{english:boolean}){
  const [n,set]=useState(0)
  useEffect(()=>{
    const timer=setInterval(()=>{if(!document.hidden&&!still())set(i=>(i+1)%4)},4500)
    return ()=>clearInterval(timer)
  },[])
  const lines=english?['Find a film or series','Magicians rob a bank','A film for a rainy evening','Something like Inception']:
    ['Найти фильм или сериал','Фокусники грабят банк','Что посмотреть в дождь?','Что-то в духе «Начала»']
  return <span aria-hidden="true" className="search-hint" key={n}>{lines[n]}</span>
}
export function MoodShortcuts({english,replace}:Pick<Props,'english'|'replace'>) {
  const rail=useRef<HTMLDivElement>(null)
  const [pause,setPause]=useState(false)
  const move=(dir:number)=>{
    const el=rail.current
    if(!el || !el.firstElementChild)return
    const width=el.firstElementChild.getBoundingClientRect().width
    const step=width*Math.max(1,Math.floor(el.clientWidth/width))
    const max=el.scrollWidth-el.clientWidth
    const left=dir>0 && el.scrollLeft>=max-1 ? 0 : dir<0 && el.scrollLeft<=1 ? max : el.scrollLeft+step*dir
    el.scrollTo({left,behavior:still()?'instant':'smooth'})
  }
  useEffect(()=>{
    const timer=setInterval(()=>{
      const el=rail.current
      if(!el || pause || document.hidden || still() || el.matches(':hover,:focus-within,:active') || el.parentElement?.matches(':hover,:focus-within,:active'))return
      move(1)
    },6500)
    return ()=>clearInterval(timer)
  },[pause])
  return <div className="mood-shortcuts" onPointerDown={()=>setPause(true)} onPointerLeave={()=>setPause(false)} onPointerCancel={()=>setPause(false)}>
    <span className="mood-spark"><Sparkles size={21} aria-hidden="true"/></span>
    <div className="mood-track" ref={rail}>
      {ideas.map(pair=>{
        const phrase=pair[english?1:0]
        return <button key={pair[0]} type="button" onClick={()=>replace(phrase)}><span>{phrase}</span></button>
      })}
    </div>
    {[-1,1].map(dir=><button className="mood-step" type="button" key={dir} onClick={()=>move(dir)}
      aria-label={dir<0?(english?'Previous ideas':'Назад к подсказкам'):(english?'More ideas':'Ещё идеи')}>
      {dir<0?<ChevronLeft size={17}/>:<ChevronRight size={17}/>}</button>)}
  </div>
}

export function MoodCaption({english,query}:Pick<Props,'english'|'query'>) {
  const intent = moodIntent(query)
  if (!intent) return null
  return <div role="status" className="mood-caption">{intent.label(english)}</div>
}

export function SearchHelp({english, query, replace, showAll}: Props) {
  const text = (ru: string, en: string) => english ? en : ru
  const trimmed = query.trim()
  const shorter = trimmed.replace(/\b(?:19|20)\d{2}\b/g, '').trim()
  const removeYear = shorter.length >= 2 && shorter !== trimmed && !/https?:|\//i.test(trimmed)
  if(!trimmed && !showAll)return <MoodShortcuts english={english} replace={replace}/>
  return <div className="lookup-help">
    <div role="status">
      <strong>{showAll ? text('Есть совпадения в другом формате', 'Matches in another format')
        : trimmed ? text('Ничего не нашли', 'No matches') : text('Что посмотреть?', 'What would you like to watch?')}</strong>
      {!showAll && <p>{trimmed
        ? text('Проверьте название или попробуйте имя персонажа.', 'Check the spelling or try a character’s name.')
        : text('Опишите настроение, компанию или сцену из фильма.', 'Describe your mood, who’s watching or a scene.')}</p>}
    </div>

    {(showAll || trimmed) && <div className="lookup-actions">
      {showAll ? <button type="button" onClick={showAll}>{text('Показать всё', 'Show all matches')}</button>
        : <>
          {removeYear && <button type="button" onClick={() => replace(shorter)}>{text('Искать без года', 'Search without year')}</button>}
          <button type="button" onClick={() => replace('')}>{text('Очистить поиск', 'Clear search')}</button>
        </>}
    </div>}
  </div>
}
