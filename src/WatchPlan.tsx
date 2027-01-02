import {useEffect,useMemo,useState} from 'react'
import {CalendarDays,Clock3,ChevronDown,EyeOff} from 'lucide-react'
import {ShelfTitle} from './PosterShelf'
import { getLanguage } from './i18n'
import { recommendations } from './recommendations'
import {finishAt, fits, upcoming, type Airing} from './plan'
import type {Movie,Taste,TitleScore} from './types'
import type {RecommendationVote} from './viewerPreferences'
import './watch-plan.css'

type Props={selected?:'time'|'calendar';pool:Movie[];history:Movie[];saved:Movie[];scores:Record<number,TitleScore>;taste:Taste;votes:readonly RecommendationVote[];open:(m:Movie)=>void;load:(n:number)=>Promise<Movie[]>}
const cached=new Map<string,{at:number;rows:Airing[]}>()
async function schedule(id:string,signal:AbortSignal) {
  const previous=cached.get(id)
  if(previous && Date.now()-previous.at<1800000)return previous.rows.filter(e=>e.time>Date.now())
  const get=async(path:string)=>{
    const res=await fetch('https://api.tvmaze.com/'+path,{signal:AbortSignal.any([signal,AbortSignal.timeout(6500)]),referrerPolicy:'no-referrer'})
    if(!res.ok) throw Error()
    return res.json()
  }
  const show=await get('lookup/shows?imdb='+id)
  if(!Number.isSafeInteger(show.id))throw Error()
  const rows=upcoming(await get('shows/'+show.id+'/episodes'),Date.now())
  if(cached.size >= 80)cached.delete(cached.keys().next().value!)
  cached.set(id,{at:Date.now(),rows})
  return rows
}
function Calendar({saved,history,open}:Props) {
  const en=getLanguage()==='en'
  const series=useMemo(()=>Array.from(new Map([...saved,...history].filter(m=>m.type==='series').map(m=>[m.id,m])).values()),[saved,history])
  const key=series.map(m=>m.imdbId||'-').join(',')
  const [limit,setLimit]=useState(6)
  const [version,retry]=useState(0)
  const [dates,setDates]=useState<Record<string,Airing[]|null>>({})
  const [busy,setBusy]=useState(true)
  useEffect(()=>{
    const controller=new AbortController()
    const ids=[...new Set(key.split(',').filter(id=>/^tt[0-9]{7,10}$/.test(id)))].slice(0,limit)
    setDates({});setBusy(true)
    let timer:number
    async function step(){
      const id=ids.shift()
      if(!id){setBusy(false);return}
      const rows=await schedule(id,controller.signal).catch(()=>null)
      if(controller.signal.aborted)return
      setDates(old=>({...old,[id]:rows}))
      if(ids.length)timer=window.setTimeout(step,1100)
      else setBusy(false)
    }
    void step()
    return ()=>{controller.abort();clearTimeout(timer)}
  },[key,limit,version])
  const rows=series.flatMap(movie=>(dates[movie.imdbId||'']||[]).map(e=>({...e,movie}))).sort((a,b)=>a.time-b.time)
  const fmt=new Intl.DateTimeFormat(en?'en':'ru',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const failed=Object.values(dates).includes(null)
  return <>
    <small>{en?'Local airtimes from TVmaze (CC BY-SA). Streaming availability may differ.':'Премьеры по местному времени · TVmaze (CC BY-SA). В плеерах серии могут появиться позже.'}</small>
    {rows.map(({movie,...e})=><div className="plan-air" key={movie.id+'-'+e.season+'-'+e.number}>
      <button type="button" onClick={()=>open(movie)}><b>{movie.title}</b><time dateTime={new Date(e.time).toISOString()}>{fmt.format(e.time)}</time></button>
      <details><summary><EyeOff size={14}/>{en?'Season ':'Сезон '}{e.season} · {en?'Episode ':'Серия '}{e.number} · {en?'Spoilers':'Спойлеры'}</summary>
        {e.image&&<img alt="" loading="lazy" src={e.image}/>}<strong>{e.name}</strong>{e.plot&&<p>{e.plot}</p>}
      </details>
    </div>)}
    {busy?<p role="status">{en?'Checking dates…':'Проверяем даты…'}</p>:<>
      {!rows.length&&!failed&&<p>{!series.length?(en?'Save a series to see its schedule.':'Добавьте сериал в коллекцию, чтобы здесь появились даты.'):(en?'No confirmed dates found.':'Подтверждённых дат пока нет.')}</p>}
      {failed&&<button type="button" onClick={()=>retry(v=>v+1)}>{en?'Some dates unavailable · Retry':'Часть дат недоступна · Повторить'}</button>}
      {new Set(series.map(m=>m.imdbId).filter(id=>id&&/^tt[0-9]{7,10}$/.test(id))).size>limit&&<button type="button" onClick={()=>setLimit(n=>n+6)}>{en?'Check more shows':'Проверить ещё сериалы'}</button>}
    </>}
  </>
}

function Timed(props:Props) {
  const {pool,saved,history,scores,taste,votes,open,load}=props
  const en=getLanguage()==='en'
  const [minutes,set]=useState(60)
  const [now,tick]=useState(Date.now)
  useEffect(()=>{
    const timer=setInterval(()=>{if(!document.hidden)tick(Date.now())},30000)
    return ()=>clearInterval(timer)
  },[])
  const [extra,update]=useState<Movie[]>()
  useEffect(()=>{
    let live=true
    update(undefined)
    load(minutes).catch(()=>[]).then(items=>{if(live)update(items)})
    return ()=>{live=false}
  },[minutes,load])
  const list=useMemo(()=>{
    const seen=new Set(history.filter(m=>m.completed).map(m=>m.id))
    const available=[...saved,...pool,...(extra||[])].filter(m=>fits(m,minutes)&&!seen.has(m.id))
    const ranked=recommendations(available,history,[],0,[],taste,scores,votes)
    const close=ranked.filter(movie=>movie.runtime!>=minutes*.65)
    const shorter=ranked.filter(movie=>movie.runtime!<minutes*.65 && movie.runtime!>=Math.min(20,minutes/2))
    return [...close,...shorter].slice(0,6)
  },[minutes,pool,extra,saved,history,taste,scores,votes])
  return <>
    <div className="plan-toolbar">
    <h2>{en?'How much time do you have?':'Сколько есть времени?'}</h2>
    <div className="plan-switch" role="group" aria-label={en?'Time available':'Свободное время'}>
      {[30,60,90,120].map(n=><button type="button" key={n} aria-pressed={minutes===n} onClick={()=>set(n)}>{n} {en?'min':'мин'}</button>)}
    </div>
    </div>
    {!list.length&&<p role="status">{!extra?(en?'Looking for films…':'Ищем фильмы…'):(en?'Try a longer time slot.':'Пока нет подходящих фильмов. Попробуйте увеличить время.')}</p>}
    {list.length>0&&<div className="poster-shelf">{list.map(m=>
      <ShelfTitle key={m.id} kind="plan-film" movie={m} open={open} caption={<>
        {m.runtime} {en?'min':'мин'} <small>· {en?'until':'до'} {finishAt(m.runtime!*60,0,now)}</small>
      </>}/>
    )}</div>}
  </>
}
export function WatchPlan(props:Props){
  const [mobileTab,set]=useState('')
  const tab=props.selected||mobileTab
  const en=getLanguage()==='en'
  return <section className="watch-plan">
    {!props.selected&&<div className="plan-switch">{[['time',en?'By duration':'По времени'],['calendar',en?'Episode calendar':'Календарь серий']].map(([id,label])=>
      <button key={id} type="button" aria-expanded={tab===id} onClick={()=>set(tab===id?'':id)}>
        {id==='time'?<Clock3 size={16}/>:<CalendarDays size={16}/>}{label}<ChevronDown size={13}/>
      </button>)}</div>}
    {tab&&<div className="plan-panel" data-plan={tab}>{tab==='time'?<Timed {...props}/>:<Calendar {...props}/>}</div>}
  </section>
}
