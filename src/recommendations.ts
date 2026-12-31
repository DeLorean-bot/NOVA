import type { Movie, Taste, TitleScore } from './types'
import { allowedSuggestion, EMPTY_TASTE, genreKey, tasteModel } from './taste.ts'

import { preferences, type RecommendationVote } from './viewerPreferences.ts'

export function recommendations(pool: Movie[], history: Movie[], favorites: Movie[], seed = 0, seen: number[] = [], taste: Taste = EMPTY_TASTE, scores: Readonly<Record<number, TitleScore>> = {}, votes: readonly RecommendationVote[] = [], community: readonly {id:number;affinity:number}[]=[]): Movie[] {
  // Optional aggregate from consenting peers. Never bypass local blocks or explicit ratings.
  const neighbors=new Map(community.filter(row=>Number.isFinite(row.affinity)).map(row=>[row.id,Math.max(-1,Math.min(1,row.affinity))]))
  const feedback = preferences(history,taste,scores,votes)
  const watched = history.filter(m => (m.watchedSeconds || 0) >= 120)
  const excluded = new Set([...history.filter(m => m.completed).map(m => m.id), ...favorites.map(m => m.id)])
  const genre = genreKey, model = tasteModel(history, favorites, taste, scores)
  const recent = new Set(seen)
  const eligible = [...new Map(pool.filter(m => !excluded.has(m.id) && !feedback.rejected.has(m.id) && scores[m.id] === undefined && allowedSuggestion(m, taste)).map(m => [m.id, m])).values()]

  // Explicit scores narrow personal picks. Keep exploration for broader profiles.
  const ratings=Object.values(scores)
  const strong=ratings.some(({value})=>value>=6)
  const positiveGenres = new Set([...taste.genres,...votes.filter(v=>v.value>0).flatMap(v=>v.genres)].map(genreKey))
  const affinities = new Map<number,number>()
  const personal=ratings.length ? eligible.filter(movie=>{
    const affinity=model.affinity(movie)
    affinities.set(movie.id, affinity)
    return affinity>0 || (affinity===0 && (!strong || movie.genres.some(g=>positiveGenres.has(genreKey(g)))))
  }) : eligible
  const unseen = personal.filter(movie => !recent.has(movie.id))
  const candidates = unseen.length >= 12 ? unseen : personal
  const watchedIds = new Set(watched.map(movie=>movie.id))
  const fresh = candidates.filter(movie=>!watchedIds.has(movie.id))
  const choices = (fresh.length >= 12 ? fresh : candidates).map(movie=>{
    const genres = [...new Set(movie.genres.map(genre))]
    const family = (movie.title || '').toLowerCase().split(/[:：]|\s+[-–—]\s+/)[0].replace(/\s+(?:\d+|ii|iii|iv|v)$/,'').trim()
    const relevance = affinities.get(movie.id) ?? model.affinity(movie)
    const jitter = Math.sin(movie.id*12.9898+seed*78.233)*43758.5453
    const base = relevance + 3*(neighbors.get(movie.id)??0) + feedback.boost(movie,genres) + (movie.rating||5)/3 + (jitter-Math.floor(jitter))*.65
      - (recent.has(movie.id)?8:0) - (watchedIds.has(movie.id)?4:0)
    return {movie, genres, family, base, penalty:0}
  })
  const result: Movie[] = []
  while (choices.length && result.length < 24) {
    let best=0
    for(let i=1;i<choices.length;i++) {
      const a=choices[i], b=choices[best]
      const diff=(a.base-a.penalty)-(b.base-b.penalty)
      if(diff>0 || (diff===0 && a.movie.id<b.movie.id)) best=i
    }
    const selected=choices.splice(best,1)[0]
    result.push(selected.movie)
    for(const candidate of choices) {
      if(selected.family && candidate.family===selected.family) candidate.penalty+=12
      const overlap=candidate.genres.reduce((count,g)=>count+Number(selected.genres.includes(g)),0)
      const union=candidate.genres.length+selected.genres.length-overlap
      if(overlap) candidate.penalty+=(model.hasProfile?1.25:2)*overlap/union
    }
  }
  return result
}
