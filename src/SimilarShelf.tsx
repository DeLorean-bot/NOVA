import { useRef } from 'react'
import { ChevronLeft,ChevronRight } from 'lucide-react'
import { useLanguage, t } from './i18n'
import { MoviePoster } from './MoviePoster'
import type {Movie} from './types'
import type { similarPicks } from './similar'
import './similar.css'

export function SimilarShelf({source,items,open}:{source:Movie;items:ReturnType<typeof similarPicks>;open:(movie:Movie)=>void}){
  const rail=useRef<HTMLDivElement>(null)
  const en=useLanguage()==='en'
  if(!items.length)return null
  const heading=en?'More like “'+source.title+'”':'Похожие на «'+source.title+'»'
  const slide=(dir:number)=>{
    const node=rail.current
    if(node) node.scrollBy({left:dir*Math.max(200,node.clientWidth*.85),behavior:document.documentElement.dataset.motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }
  return <section className="similar-shelf" aria-label={heading}>
    <div className="similar-title">
      <h2 title={heading}>{heading}</h2>
      {items.length>2 && <div>
        <button onClick={()=>slide(-1)} aria-label={en?'Previous recommendations':'Предыдущие рекомендации'}><ChevronLeft size={18}/></button>
        <button onClick={()=>slide(1)} aria-label={en?'Next recommendations':'Следующие рекомендации'}><ChevronRight size={18}/></button>
      </div>}
    </div>
    <div ref={rail} className="similar-list">
      {items.map(({movie,actor,director,plot,genres})=>{
        const reason = actor ? (en?'With ':'В ролях · ')+actor : director ? (en?'Directed by ':'Режиссёр · ')+director :
          plot ? (en?'Similar themes':'Похожая тематика') : genres.slice(0,2).map(g=>t(g)).join(' · ')
        return <button type="button" key={movie.id} onClick={()=>open(movie)} title={movie.title+' · '+reason}>
          <span className="similar-art"><MoviePoster movie={movie} thumbnail decorative/></span>
          <span><strong>{movie.title}</strong><small>{reason}</small></span>
        </button>
      })}
    </div>
  </section>
}
