import type { Movie, Taste, TitleScore } from './types'
import { matchesRegions, productionCountries } from './catalog-regions.ts'
import { episodeCount, genreKey } from './taste.ts'

export type RecommendationVote = Pick<Movie,'id'|'genres'|'country'> & {
  type?:Movie['type']; value:1|-1
}

const countries = (country?:string) => [...new Set(productionCountries(country).filter((v):v is string=>!!v))]
export function preferences(history:Movie[],taste:Taste,scores:Readonly<Record<number,TitleScore>>,votes:readonly RecommendationVote[]) {
  const explicit = new Set([...Object.keys(scores).map(Number),...taste.liked.map(m=>m.id),...taste.disliked.map(m=>m.id),...taste.hidden.map(m=>m.id)])
  const rejected = new Set<number>()
  const origins = new Map<string,number>(), positives = new Map<string,number>()
  const patterns = new Map<string,number>()
  for(const g of taste.genres) positives.set(genreKey(g),.8)
  let series=0, films=0, known=0, cis=0
  function add(movie:Pick<RecommendationVote,'country'|'type'>, weight:number) {
    if (movie.type==='series') series+=weight
    if (movie.type==='film') films+=weight
    const codes=countries(movie.country)
    if (!codes.length) return
    known+=weight
    if (matchesRegions(movie.country,['cis'])) cis+=weight
    for(const code of codes) origins.set(code,(origins.get(code)||0)+weight/codes.length)
  }
  function dislike(movie:RecommendationVote|Movie,strength=1) {
    for(const g of new Set(movie.genres.map(genreKey))){
      positives.set(g,(positives.get(g)||0)-strength*.55/Math.sqrt(movie.genres.length))
    }
    const combination=signature(movie)
    if(combination) patterns.set(combination,(patterns.get(combination)||0)+1)
  }
  function signature(movie:Movie|RecommendationVote) {
    if(!movie.type||!movie.genres.length) return ''
    return movie.type+':'+movie.genres.slice(0,2).map(genreKey).sort().join('|')
  }
  const now=Date.now()
  const counted=new Set<number>()
  for(const movie of history) {
    if(explicit.has(movie.id)||counted.has(movie.id)||(!movie.completed && (movie.watchedSeconds||0)<120)) continue
    counted.add(movie.id)
    const date=Date.parse(movie.lastWatchedAt||'')||now
    const weight=movie.completed ? 1 : Math.min(1,(movie.watchedSeconds||0)/1500)
    const depth=movie.type==="series" ? Math.min(1.5,Math.log2(Math.max(1,episodeCount(movie)))*.45) : 0
    add(movie,(weight+depth)*Math.exp(-Math.max(0,now-date)/(120*86400000)))
    if(counted.size>=80) break
  }
  for(const m of taste.liked) if(!scores[m.id]) add(m,1.3)
  for(const m of taste.disliked) if(!scores[m.id]) dislike(m)
  for(const {movie,value} of Object.values(scores)) {
    if(value>=6) add(movie,(value-5)*.32)
    if(value<=5) dislike(movie,(5.5-value)/4.5)
  }
  votes.forEach((vote,index)=>{
    if(explicit.has(vote.id)) return
    if(vote.value<0) { rejected.add(vote.id); dislike(vote,.25+.75*Math.exp(-index/32)); return }
    const weight=.25+.75*Math.exp(-index/32)
    if(!counted.has(vote.id)) add(vote,.65*weight)
    for(const g of new Set(vote.genres.map(genreKey))) positives.set(g,(positives.get(g)||0)+weight/Math.sqrt(vote.genres.length))
  })
  const format = 4*(series-films)/(series+films+5)
  return {rejected,boost(movie:Movie,genres:string[]) {
    let result=movie.type==='series'?format:-format
    const codes=countries(movie.country)
    if(codes.length && known>0) {
      const share=Math.max(...codes.map(c=>(origins.get(c)||0)))/known
      result+=known/(known+6)*(5*Math.sqrt(share)-1)
      if(known>=8 && matchesRegions(movie.country,['cis'])) {
        result+=Math.max(-2,Math.min(2,(cis/known-.25)*8))
      }
    }
    const likes=genres.reduce((sum,key)=>sum+(positives.get(key)||0),0)
    result+=4*Math.tanh(likes/Math.sqrt(Math.max(1,genres.length)))
    result-=Math.min(3,Math.max(0,(patterns.get(signature(movie))||0)-2)*.75)
    return result
  }}
}
