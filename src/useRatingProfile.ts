import { useEffect, useMemo, useState } from 'react'
import { accountKey } from './accountStorage'
import { ballot, readSeasons, stage, trainingScores, type Seasons, type Scores } from './ratingProfile'
import type { Movie, Taste } from './types'
import type { RecommendationVote } from './viewerPreferences'

const changed='nova:season-saved'
const meta=(id:number)=>accountKey('nova.season-info.'+id)
const prefix=()=>accountKey('nova.seasons.')
export function seasonVotes(id:number){
  try{return readSeasons(localStorage.getItem(prefix()+id))}catch{return {}}
}
export function saveSeason(movie:Movie,season:number,value:number){
  const key=prefix()+movie.id
  const next={...readSeasons(localStorage.getItem(key)),[season]:value}
  localStorage.setItem(key,JSON.stringify(next))
  remember(movie)
  window.dispatchEvent(new Event(changed))
  return next
}

function remember({id,type,title,genres,country}:Movie){
  if(type!=='series'||!genres.length)return
  try{
    const value=JSON.stringify({id,type,title,genres,country})
    if(localStorage.getItem(meta(id))!==value)localStorage.setItem(meta(id),value)
  }catch{/* Metadata is optional. Keep the rating even on a full device. */}
}

function read(){
  const seasons:Seasons={},info=new Map<number,Movie>()
  let ok=true
  const start=prefix()
  try{
    for(const key of Object.keys(localStorage)){
      if(!key.startsWith(start))continue
      const id=Number(key.slice(start.length))
      if(!Number.isSafeInteger(id)||id<=0||key!==start+id)continue
      try{seasons[id]=readSeasons(localStorage.getItem(key))}catch{ok=false;continue}
      try{
        const m=JSON.parse(localStorage.getItem(meta(id))||'null')
        if(m?.id===id&&m.type==='series'&&Array.isArray(m.genres)&&m.genres.every((g:unknown)=>typeof g==='string'))
          info.set(id,{...m,original:'',poster:'',cover:'',description:'',age:'',year:null,rating:null})
      }catch{/* Library or catalog can restore missing metadata. */}
    }
  }catch{ok=false}
  return {seasons,info,ok}
}

export function useRatingProfile(scores:Scores,taste:Taste,votes:readonly RecommendationVote[],sources:Movie[][],ready=true){
  const [data,setData]=useState(read)
  const key=accountKey('nova.rating-replica.v1')
  useEffect(()=>{
    const reload=()=>setData(read())
    const storage=(event:StorageEvent)=>{if(!event.key||event.key.startsWith(prefix()))reload()}
    window.addEventListener(changed,reload)
    window.addEventListener('storage',storage)
    return ()=>{window.removeEventListener(changed,reload);window.removeEventListener('storage',storage)}
  },[])
  useEffect(()=>{
    if(!ready||!data.ok||key!==accountKey('nova.rating-replica.v1'))return
    try{stage(localStorage,key,ballot(scores,data.seasons,taste,votes))}
    catch{console.warn('NOVA: не удалось сохранить очередь оценок. Исходные оценки остаются в медиатеке.')}
  },[key,ready,scores,taste,data,votes])
  const enriched=useMemo(()=>{
    const missing=new Set(Object.keys(data.seasons).map(Number).filter(id=>!data.info.has(id)))
    const found=new Map<number,Movie>()
    for(const list of [...sources,taste.liked,taste.disliked,taste.hidden]){
      if(!missing.size)break
      for(const movie of list)if(missing.has(movie.id)&&movie.type==='series'&&movie.genres.length){
        found.set(movie.id,movie)
        missing.delete(movie.id)
        if(!missing.size)break
      }
    }
    return {found,model:trainingScores(scores,data.seasons,id=>data.info.get(id)??found.get(id))}
  },[scores,data,sources,taste])
  useEffect(()=>{
    if(!enriched.found.size||key!==accountKey('nova.rating-replica.v1'))return
    enriched.found.forEach(remember)
    setData(old=>({...old,info:new Map([...old.info,...enriched.found])}))
  },[enriched,key])
  return enriched.model
}
