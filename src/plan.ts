import type { Movie } from './types'

export function finishAt(duration?:number|null, position=0, now=Date.now(), speed=1) {
  if (!duration || !Number.isFinite(duration) || duration>200000 || !(position>=0 && position<duration) || !(speed>0)) return ''
  const end=new Date(now+(duration-position)*1000/speed)
  return [end.getHours(),end.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':')
}
export function fits(movie:Movie,minutes:number) {
  return movie.type==='film' && !!movie.runtime && movie.runtime>0 && movie.runtime<=minutes
}
export type Airing={time:number;season:number;number:number;name:string;plot:string;image:string}
export function upcoming(rows:unknown,now:number):Airing[] {
  if(!Array.isArray(rows))return []
  return rows.filter(e=>Number.isInteger(e?.season)&&e.season>0&&Number.isInteger(e.number)&&e.number>0&&Date.parse(e.airstamp)>now)
    .map(e=>({time:Date.parse(e.airstamp),season:e.season,number:e.number,
      name:String(e.name||'').slice(0,140),plot:String(e.summary||'').replace(/<[^>]*>/g,'').slice(0,500),
      image:typeof e.image?.medium==='string' && e.image.medium.startsWith('https://static.tvmaze.com/')?e.image.medium:''}))
    .sort((a,b)=>a.time-b.time).slice(0,4)
}
