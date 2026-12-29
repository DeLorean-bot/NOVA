import type { Movie, Taste, TitleScore } from './types'
import genres from '../electron/genres.json' with { type: 'json' }
export const GENRES = genres
export const EMPTY_TASTE: Taste = {liked:[],disliked:[],hidden:[],genres:[],blockedGenres:[],seen:[]}
export function genreKey(value: string) {
  const text=value.toLocaleLowerCase('ru').replace(/ё/g,'е').trim()
  if(GENRES.includes(text))return text
  if(/мелодрам|романтич|romance/.test(text))return 'мелодрама'
  if(/аниме/.test(text))return 'аниме'
  if(/биограф/.test(text))return 'биография'
  const stems: [RegExp,string][]=[[/фантаст|science fiction/,'фантастика'],[/фэнтези|fantasy/,'фэнтези'],[/комеди|comedy/,'комедия'],[/драм|drama/,'драма'],[/ужас|horror/,'ужасы'],[/триллер|thriller/,'триллер'],[/боевик|action/,'боевик'],[/детектив|detective|mystery/,'детектив'],[/приключ|adventure/,'приключения'],[/анимац|мультипликац|мультфильм|animation/,'мультфильм'],[/семейн|family/,'семейный'],[/кримин|crime/,'криминал'],[/документ|documentary/,'документальный'],[/истори|historical/,'история'],[/военн|war film/,'военный'],[/мелодрам|romance/,'мелодрама']]
  return stems.find(([pattern])=>pattern.test(text))?.[1] || text
}
export function allowedSuggestion(movie: Movie, taste: Taste=EMPTY_TASTE, excludeLiked=true) {
  return ![...taste.hidden,...taste.disliked,...(excludeLiked?taste.liked:[])].some(m=>m.id===movie.id) && !movie.genres.some(g=>taste.blockedGenres.includes(genreKey(g)))
}
export const episodeCount = (movie:Movie) => Object.values(movie.episodeWatch || {}).filter(seconds=>seconds>=300).length
export function tasteModel(history: Movie[], favorites: Movie[], taste: Taste = EMPTY_TASTE, scores: Readonly<Record<number, TitleScore>> = {}) {
  const weights = new Map<string, number>()
  const negative=new Map<string,number>()
  const penalize=(movie:Movie, strength:number)=>{
    const key=movie.genres.map(genreKey).sort().join('|')
    if(key) negative.set(key,Math.max(negative.get(key)||0,strength))
  }
  for(const movie of taste.disliked) if(!scores[movie.id]) penalize(movie,1)
  const references: { keys: string[]; movie: Movie; weight: number; kind: 'watched' | 'liked' | 'saved' }[] = []
  const opinions = new Set([...taste.liked, ...taste.disliked, ...taste.hidden].map(movie => movie.id))
  const hasOpinion = (movie: Movie) => opinions.has(movie.id) || scores[movie.id] !== undefined
  const add = (movie: Movie, weight: number, kind: typeof references[number]['kind']) => {
    references.push({ movie, weight, kind, keys: [...new Set(movie.genres.map(genreKey))] })
    movie.genres.forEach((genre, index) => {
      const key = genreKey(genre)
      const factor = index === 0 ? 1.35 : 1
      weights.set(key, (weights.get(key) || 0) + weight * factor / Math.sqrt(movie.genres.length))
    })
  }
  const date = (movie: Movie) => Date.parse(movie.lastWatchedAt || '') || 0
  const watched = history.filter(movie => (movie.watchedSeconds || 0) >= 120 && !hasOpinion(movie))
    .sort((a, b) => date(b) - date(a)).slice(0, 30)
  watched.forEach((movie, index) => {
    const days = Math.max(0, (Date.now() - date(movie)) / 86400000)
    const recency = date(movie) ? Math.exp(-days / 60) : 1 / (1 + index / 8)
    const seconds = movie.watchedSeconds || 0
    const fraction = movie.watchedDuration ? Math.min(1, seconds / movie.watchedDuration) : 0
    const engagement = Math.min(3,Math.log2(1+episodeCount(movie))) + Math.min(4, Math.log1p(seconds / 120)) + 4 * fraction + (movie.completed ? 3 : 0)
    add(movie, engagement * recency, 'watched')
  })
  favorites.filter(movie => !hasOpinion(movie)).slice(0, 40).forEach(movie => add(movie, 2, 'saved'))
  taste.liked.filter(movie => !scores[movie.id]).slice(0, 60).forEach(movie => add(movie, 8, 'liked'))

  for (const { movie, value } of Object.values(scores)) {
    const weight = (value - 5.5) * 2
    if (weight > 0) add(movie, weight, 'liked')
    else penalize(movie,-weight/8)

  }
  return {
    affinity: (movie: Movie) => {
      const keys = new Set(movie.genres.map(genreKey))
      const genres = [...keys].reduce((score, key) => score + 3 * Math.log1p((weights.get(key) || 0) / 3), 0) / Math.sqrt(Math.max(1, keys.size))
      const primaryKey = genreKey(movie.genres[0] || '')
      const similar = references.reduce((best, reference) => {
        const shared = reference.keys.filter(key => keys.has(key)).length
        const primary = reference.keys[0] && reference.keys[0] === primaryKey ? reference.weight * .5 : 0
        const overlap = shared >= 2 ? reference.weight * shared / Math.max(keys.size, reference.movie.genres.length) : 0
        return Math.max(best, primary + overlap)
      }, 0)
      const penalty=negative.get([...keys].sort().join('|')) || 0
      return genres + similar * .6 - penalty
    },
    hasProfile: weights.size > 0,
    reason: (movie: Movie) => {
      const keys = new Set(movie.genres.map(genreKey))
      const match = references.map(reference => ({
        ...reference, score: reference.weight * reference.keys.filter(key => keys.has(key)).length / Math.max(1, reference.movie.genres.length),
      })).sort((a, b) => b.score - a.score)[0]
      if (!match || match.score <= 0) return 'По вашим просмотрам'
      const reason = { liked: 'Вам понравился', saved: 'В вашей коллекции', watched: 'Вы смотрели' }[match.kind]
      return reason + ' «' + match.movie.title + '»'
    },
  }
}
