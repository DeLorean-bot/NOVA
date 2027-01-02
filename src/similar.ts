import { genreKey,allowedSuggestion } from './taste.ts'
import { storyWords } from './search.ts'
import { clues } from './associations.ts'
import type {Movie,Taste,TitleScore} from './types'

const normalize=(s:string)=>s.trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ')
function names(s=''){
  return [...new Set(s.split(/[,;|\n]/).map(n=>n.trim()).filter(n=>n.length>2 && !/^(?:нет|unknown|неизвест)/i.test(n)))]
}
const facts = new WeakMap<Movie,ReturnType<typeof index>>()
function index(m:Movie){
  const plot=m.description||''
  const words = new Set(plot.split(/[.!?]+/).slice(0,5).flatMap(storyWords)
    .filter(w=>w.length>=5 && !/^(?:котор|своег|самог|после|вмест|жизн|станов|долж|начина|самы|однаж|оказыв|приход|человек|главн|истор|событ)/.test(w)))
  return {words,tags:new Set(clues(plot)),genres:new Set(m.genres.map(genreKey)),
    cast:names(m.actors),directors:names(m.directors)}
}
function read(m:Movie){
  const known=facts.get(m)
  if(known)return known
  const value=index(m)
  facts.set(m,value)
  return value
}
type Options={history:Movie[];scores:Record<number,TitleScore>;taste:Taste;skip?:Set<number>}
export function likedSource({history,scores,taste}:Options,last?:Movie|null){
  const recent = last && scores[last.id]?.value>=7 && allowedSuggestion(last,taste,false) ? scores[last.id].movie : history.find(m=>scores[m.id]?.value>=7 && allowedSuggestion(m,taste,false))
  const score = recent ? scores[recent.id] : Object.values(scores).filter(s=>s.value>=7 && allowedSuggestion(s.movie,taste,false)).sort((a,b)=>b.value-a.value)[0]
  if (!score) return
  const m=score.movie
  return recent && (recent.description || recent.actors) ? recent : m
}
export function similarPicks(source:Movie,pool:Movie[],options:Options,limit=10){
  const seen=new Set(options.history.filter(m=>m.completed).map(m=>m.id))
  const base=read(source)
  const actors=new Set(base.cast.map(normalize)), directors=new Set(base.directors.map(normalize))
  const ranked = [...new Map(pool.map(m=>[m.id,m])).values()].flatMap(movie=>{
    if(movie.id===source.id || seen.has(movie.id) || movie.completed || options.scores[movie.id] ||
       options.skip?.has(movie.id) || !allowedSuggestion(movie,options.taste,false))return []
    const item=read(movie)
    const actor=item.cast.find(n=>actors.has(normalize(n)))
    const director=item.directors.find(n=>directors.has(normalize(n)))
    const genres=[...item.genres].filter(g=>base.genres.has(g))
    const topics=[...item.tags].filter(n=>base.tags.has(n))
    const words=[...item.words].filter(w=>base.words.has(w))
    const story = Math.min(10,topics.length*2.5+words.length*1.7)
    if (!actor && !director && !genres.length && story<3) return []
    const score = story+(actor?5:0)+(director?5:0)+Math.min(6,genres.length*2)+
      Number(movie.type===source.type)+Number(movie.genres[0] && genreKey(movie.genres[0])===genreKey(source.genres[0]||'') || false)+
      (movie.rating||5)*.24
    return [{movie,score,actor,director,genres,plot:story>=3}]
  }).sort((a,b)=>b.score-a.score)
  const precise = ranked.filter(item=>item.actor || item.director || item.plot || item.genres.length>=2)
  // Don't fill a good shortlist with unrelated titles from a single broad genre.
  const shortlist = precise.length>=3 ? precise : ranked
  // Leave room for other stories when one cast member has many sequels.
  const picks:typeof ranked=[],rest:typeof ranked=[]
  const used=new Map<string,number>()
  for(const row of shortlist){
    const key=row.actor || row.director
    if(key && (used.get(key)??0)>=3)rest.push(row)
    else {picks.push(row); if(key)used.set(key,(used.get(key)??0)+1)}
  }
  return [...picks,...rest].slice(0,limit)
}
