// Per-account timings only. Never store frames, OCR results or stream URLs.
const valid = r => r && Number.isSafeInteger(r.id) && r.id>0 &&
  Number.isInteger(r.season) && Number.isInteger(r.episode) &&
  typeof r.provider==='string' && r.provider.length<=80 &&
  Number.isFinite(r.duration) && r.duration>600 && r.duration<=200000 &&
  Number.isFinite(r.start) && r.start>=r.duration*.70 && r.start<r.duration
function restore(rows){
  return Array.isArray(rows) ? rows.filter(valid).slice(-500).map(({id,season,episode,provider,duration,start,rejected})=>
    ({id,season,episode,provider,duration,start,rejected:!!rejected})) : []
}
function edition(movie,facts,provider){
  const series=movie.type==='series'
  if(series && (!facts.episode?.season || !facts.episode.episode))return null
  return {id:movie.id,season:series?facts.episode.season:0,episode:series?facts.episode.episode:0,
    provider:String(provider||'').slice(0,80),duration:Math.round(facts.duration)}
}
function same(a,b){
  return a.id===b.id && a.season===b.season && a.provider===b.provider && a.episode===b.episode && Math.abs(a.duration-b.duration)<=1
}
function remember(rows,edition,start,rejected=false){
  const entry={...edition,start,rejected}
  if(!valid(entry))return rows
  const old=rows.find(r=>same(r,entry))
  if(!rejected && old && (old.rejected ? start<=old.start+12 : start>=old.start))return rows
  return [...rows.filter(r=>!same(r,entry)),entry].slice(-500)
}
function prediction(rows,edition){
  if(!edition)return null
  const exact=rows.find(r=>same(r,edition))
  if(exact)return exact.rejected?null:exact.start
  if(!edition.season)return null
  // Only comparable cuts from other episodes of this season may vote.
  const ends=new Map()
  for(const row of rows){
    if(row.id!==edition.id || row.provider!==edition.provider || row.season!==edition.season ||
       row.episode===edition.episode || row.rejected || Math.abs(row.duration-edition.duration)>edition.duration*.15)continue
    ends.set(row.episode,row.duration-row.start)
  }
  const times=[...ends.values()].slice(-5).sort((a,b)=>a-b)
  if(times.length<3 || times.at(-1)-times[0]>3)return null
  const tail=times[Math.floor(times.length/2)]
  return tail<=edition.duration*.30 ? edition.duration-tail : null
}
function onset(history,time){
  const samples=history.flat()
  const first=Math.min(time,...samples.filter(s=>s.jobs.size && time-s.time<=7).map(s=>s.time))
  const before=Math.max(-Infinity,...samples.filter(s=>s.time<first && !s.jobs.size && !s.names.size).map(s=>s.time))
  return first-before<=3 ? (first+before)/2 : first
}
function rejected(rows,edition,time){
  return !!edition && rows.some(row=>row.rejected && same(row,edition) && time<=row.start+12)
}
function due(start,facts,delta){
  return start!=null && delta>0 && !facts.paused && !facts.seeking &&
    facts.time>=start-2.5 && facts.time<=start+3
}
module.exports={restore,edition,remember,prediction,due,onset,rejected}
