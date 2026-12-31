import type { Movie, Taste, TitleScore } from './types'
import type { RecommendationVote } from './viewerPreferences'

export type Seasons = Record<number,Record<number,number>>
export type Scores = Readonly<Record<number,TitleScore>>
const validId = (n:number) => Number.isSafeInteger(n) && n>0 && n<=999999999999
const isScore = (n:unknown): n is number => typeof n==='number' && Number.isInteger(n) && n>=1 && n<=10
export function readSeasons(raw:string|null):Record<number,number> {
  const data=JSON.parse(raw||'{}')
  if(!data || typeof data!=='object' || Array.isArray(data))throw Error('Invalid season ratings')
  return Object.fromEntries(Object.entries(data).filter(([k,v])=>validId(+k)&&String(+k)===k&&isScore(v))) as Record<number,number>
}

// Keep the public series score untouched. One series contributes at most one reference.
export function trainingScores(scores:Scores,seasons:Seasons,resolve:(id:number)=>Movie|undefined):Scores {
  const out={...scores}
  for(const [key,rows] of Object.entries(seasons)){
    const id=Number(key), values=Object.values(rows).filter(isScore)
    if(!values.length)continue
    const title=scores[id],movie=title?.movie??resolve(id)
    if(!movie||movie.type!=='series'||movie.id!==id)continue
    const mean=values.reduce((a,b)=>a+b,0)/values.length
    const mix=title ? title.value+(mean-title.value)*.25 : mean
    const value=!title ? mean : title.value>=6 ? Math.max(6,mix) : Math.min(5,mix)
    out[id]={movie,value}
  }
  return out
}

// Local replica for a future opt-in endpoint. No titles, playback history or account identifiers.
export type Ballot = Record<string,number>
export function ballot(scores:Scores,seasons:Seasons,taste:Taste,votes:readonly RecommendationVote[]):Ballot {
  const result:Ballot={}
  for(const {movie,value} of Object.values(scores))if(validId(movie.id)&&isScore(value))result['title/'+movie.id]=value
  for(const [id,rows] of Object.entries(seasons))for(const [season,n] of Object.entries(rows))
    if(validId(+id)&&validId(+season)&&+season<100000&&isScore(n))result['season/'+Number(id)+'/'+Number(season)]=n
  for(const key of ['liked','disliked','hidden'] as const)for(const {id} of taste[key])
    if(validId(id))result['opinion/'+id]=key==='liked'?1:key==='hidden'?-2:-1
  for(const {id,value} of votes)if(validId(id)&&Math.abs(value)===1)result['similar/'+id]=value
  return result
}

type Replica={current:Ballot;confirmed:Ballot;retry?:string[]}
type Store=Pick<Storage,'getItem'|'setItem'>
function load(store:Store,key:string):Replica {
  const raw=store.getItem(key)
  if(!raw)return {current:{},confirmed:{}}
  const r=JSON.parse(raw)
  for(const data of [r.current,r.confirmed]){
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid rating replica')
    for(const [field,value] of Object.entries(data)){
      if(typeof value==='number' && (
        (/^(title\/[1-9]\d*|season\/[1-9]\d*\/[1-9]\d*)$/.test(field)&&isScore(value))||
        (/^opinion\/[1-9]\d*$/.test(field)&&[1,-1,-2].includes(value))||
        (/^similar\/[1-9]\d*$/.test(field)&&Math.abs(value)===1)))continue
      throw Error('Invalid rating entry')
    }
  }
  if(r.retry!==undefined&&(!Array.isArray(r.retry)||r.retry.some((k:unknown)=>typeof k!=='string'||!Object.hasOwn(r.confirmed,k))))throw Error('Invalid pending ratings')
  return r
}

export function stage(store:Store,key:string,current:Ballot){
  const r=load(store,key)
  if(Object.keys(current).length===Object.keys(r.current).length &&
     Object.keys(current).every(k=>current[k]===r.current[k]))return
  store.setItem(key,JSON.stringify({...r,current}))
}

const sending=new Set<string>()
// Transport must authenticate the current account and atomically upsert this device's changes.
// It returns true only after a durable commit. A retry carries the same absolute values.
export async function flushRatings(store:Store,key:string,consent:()=>boolean,
  send:(patch:Record<string,number|null>)=>Promise<boolean>){
  if(!consent()||sending.has(key))return false
  sending.add(key)
  try{
    const {current,confirmed,retry=[]}=load(store,key)
    const patch:Record<string,number|null>={}
    for(const k of new Set([...Object.keys(current),...Object.keys(confirmed)]))
      if(current[k]!==confirmed[k])patch[k]=current[k]??null
    for(const field of retry)patch[field]=current[field]??null
    if(!Object.keys(patch).length)return true
    // The server may have committed even if the reply is lost. Remember all
    // attempted fields until a receipt arrives, including reverted ratings.
    const uncertain={...confirmed}
    for(const field of Object.keys(patch)){
      if(current[field]===undefined)continue
      if(confirmed[field]===undefined)uncertain[field]=current[field]
    }
    store.setItem(key,JSON.stringify({current,confirmed:uncertain,retry:Object.keys(patch)}))
    if(!await send(patch)||!consent()||!store.getItem(key))return false
    const updated=load(store,key)
    store.setItem(key,JSON.stringify({current:updated.current,confirmed:current}))
    return true
  }finally{sending.delete(key)}
}
