import { useEffect, useRef, useState } from 'react'
import { client, useAccount } from './LiveCommunity'
import { clues, clueKey, suggestedIds, nearestClue } from './associations'
import { storyWords } from './search'
import type { Movie } from './types'

type Lookup = (id: number, signal: AbortSignal) => Promise<Movie | undefined>
const empty = { movies: [] as Movie[], learned: [] as number[] }
const valid = (id: number) => Number.isSafeInteger(id) && id > 0
function memory(owner: string): [string,number][] {
  try {
    const entries = JSON.parse(localStorage.getItem(owner) ?? '[]')
    return entries.filter((pair: unknown) => Array.isArray(pair) && typeof pair[0] === 'string' && valid(pair[1])).slice(0,100)
  } catch { return [] }
}

// Only numeric concept keys can go to the shared service. Arbitrary
// vocabulary is learnt on this device, separately for each account.
async function localKey(query:string) {
  if (/https?:|@|^\s*(?:tmdb|imdb)\s*:/i.test(query) || !globalThis.crypto?.subtle) return ''
  const terms = storyWords(query).filter(term=>term.length>=3)
  if (!terms.length) return ''
  const bytes = new TextEncoder().encode(terms.sort().join(' '))
  const digest = await crypto.subtle.digest('SHA-256',bytes)
  return 'word:' + Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
}

export function useAssociations(text: string, lookup: Lookup, history:Movie[], scores:Record<number,{value:number}>) {
  const user = useAccount()?.id
  const owner = 'nova.associations.v1.' + (user ?? 'local')
  const query = text.trim()
  const [result,setResult] = useState({query:'',owner:'', ...empty})
  const sharing = () => !!user && localStorage.getItem('nova.share.clues.v2.'+user)==='1'
  const playing = useRef<{owner:string;id:number;key:string;start:number;at:number}|null>(null)
  const lastScores = useRef(scores)
  const sharedKey = 'nova.shared.movies.'+user
  useEffect(()=>{
    const previous=lastScores.current
    lastScores.current=scores
    if(!client || !sharing()) {playing.current=null;return}
    if (!playing.current && previous===scores)return
    const voted=previous!==scores ? memory(sharedKey) : []
    const pick=playing.current
    if(pick && pick.owner===owner){
      const current=history.find(m=>m.id===pick.id)
      const seconds=(current?.watchedSeconds||0)-pick.start
      if(Date.now()-pick.at>3600000) playing.current=null
      else if(seconds>=30 || scores[pick.id]?.value!==previous[pick.id]?.value && scores[pick.id]){
        playing.current=null
        const {key,id}=pick
        void client.rpc('nova_vote_clues',{tags:key,title_id:id}).then(({error})=>{
          if(error || !sharing())return
          const entries=memory(sharedKey).filter(([,movie])=>movie!==id)
          localStorage.setItem(sharedKey,JSON.stringify([[key,id],...entries].slice(0,100)))
          const stars=lastScores.current[id]?.value
          if(stars)void client!.rpc('nova_clue_rating',{title_id:id,stars}).then(()=>{})
        })
      }
    }
    if(previous!==scores)for(const [,id] of voted){
      if(previous[id]?.value!==scores[id]?.value)
        void client.rpc('nova_clue_rating',{title_id:id,stars:scores[id]?.value??null}).then(()=>{})
    }
  },[history,scores,owner])
  const pending = useRef<{key:string;query:string;id:number;owner:string;at:number} | null>(null)

  useEffect(() => {
    if (!query) return
    const ids = clues(query)
    const key = clueKey(ids)
    const seeds = suggestedIds(ids,query)

    const controller = new AbortController()
    const {signal} = controller
    const timer = setTimeout(async () => {
      const saved = memory(owner)
      const wordKey = saved.length ? await localKey(query).catch(()=>'') : ''
      if (signal.aborted) return
      const local = (wordKey && saved.find(([tag])=>tag===wordKey)?.[1]) ||
        nearestClue(saved,key)
      const learned = local ? [local] : []
      const seen = new Set<number>()
      const movies: Movie[] = []
      const publish = () => {
        if (!signal.aborted) setResult({query,owner,learned:[...learned],movies:[...movies]})
      }
      const resolve = (id: number) => {
        if (!valid(id) || seen.has(id) || signal.aborted) return
        seen.add(id)
        void lookup(id,signal).then(movie => {
          if (movie?.id === id && !signal.aborted) { movies.push(movie); publish() }
        }).catch(()=>{})
      }
      if (local) { publish(); resolve(local) }
      seeds.forEach(resolve)
      if (key && client && user && sharing()) {
        void client.rpc('nova_clue_matches',{tags:key}).abortSignal(signal).then(({data})=>{
          if (signal.aborted || !Array.isArray(data)) return
          for (const row of data.slice(0,3)) {
            const id = Number(row.movie)
            if (valid(id) && !learned.includes(id)) { learned.push(id); resolve(id) }
          }
          publish()
        })
      }
    },280)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query,owner,user,lookup])

  function select(movie: Movie) {
    const key = clueKey(clues(query))
    pending.current = query ? {key,query,id:movie.id,owner,at:Date.now()} : null
  }
  function played(movie: Movie) {
    const pick = pending.current
    pending.current = null
    if (!pick || pick.owner!==owner || pick.id!==movie.id || Date.now()-pick.at>600000) return
    const {key,id} = pick
    void localKey(pick.query).catch(()=>'').then(wordKey=>{
      const keys = [key,wordKey].filter(Boolean)
      if (!keys.length) return
      const previous = memory(owner).filter(([tag])=>!keys.includes(tag))
      localStorage.setItem(owner,JSON.stringify([...keys.map(tag=>[tag,id]),...previous].slice(0,100)))
    }).catch(()=>{})
    try {
      if (key && client && user && sharing()) {
        playing.current={owner,id,key,start:history.find(m=>m.id===id)?.watchedSeconds||0,at:Date.now()}
      }
    } catch { /* Storage is optional. Playback must continue. */ }
  }
  return { ...(result.query===query && result.owner===owner ? result : empty), select, played }
}
