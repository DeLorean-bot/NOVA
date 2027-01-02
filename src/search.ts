import { clues, suggestedIds, hintedTitle } from './associations.ts'
function normalize(text: string): string {
  return text.toLocaleLowerCase('ru').replace(/ё/g, 'е').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}
function distance(a: string, b: string): number {
  let older: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) row[j]=Math.min(row[j],older[j-2]+1)
    }
    older=previous
    previous = row
  }
  return previous[b.length]
}
const plotFiller = new Set(normalize('что где как когда который которая которые чтобы про это там все фильм фильме кино сериал сюжете история помню очень найти ищу меня потом один одна типа типо короче там чото чета чё чел чуваки вроде какой какая какие этот просто был была были было что-то говорят помню происходит такое вообще пацан както названием называется значит отзыв отзыве отзывах рецензия рецензии пишут писали критики the and about movie film series where which that then this from with remember review reviews critics').split(' '))

function plotTerms(text: string) {
  return [...new Set(text.split(' ').filter(word => word.length >= 3 && !plotFiller.has(word)).map(word => {
    const stem = word.replace(/(?:иями|ами|ями|ого|ему|ому|ыми|ими|ом|ем|ам|ям|ать|ить|ять|ает|яет|ают|яют|ется|атся|ятся|ах|ях|ой|ий|ая|ые|ие|ов|ев|а|я|ы|и|е|у|ю)$/u, '')
    return stem.length >= 4 ? (stem.length > 4 && stem.endsWith('ь') ? stem.slice(0,-1) : stem) : word
  }))]
}

// Use a one-edit scan for most pairs, reserving full distance for likely matches.
function nearWord(a: string, b: string) {
  if (a.length < 5 || Math.abs(a.length-b.length)>2) return false
  // Two edits are reasonable for long words, but only after a cheap
  // shared-fragment check. Short words have too many unrelated neighbours.
  if (a.length >= 8 && b.length >= 7 &&
      ((a[0]===b[0] && a.startsWith(b.slice(0,3))) || (a[a.length-1]===b[b.length-1] && a.endsWith(b.slice(-3))))) {
    return distance(a,b)<=2
  }
  if (Math.abs(a.length-b.length)>1) return false
  let i=0
  while(i<a.length && a[i]===b[i]) i++
  let j=i
  if(a.length>b.length) i++
  else if(a.length<b.length) j++
  else {
    if(a[i]===b[i+1] && a[i+1]===b[i]) { i++; j++ }
    i++; j++
  }
  while(i<a.length && a[i]===b[j]) { i++; j++ }
  return i>=a.length
}

export function storyWords(query: string) {
  return plotTerms(normalize(query)).filter(word=>
    word.length<=40 && !/^\d+$/.test(word) &&
    !/^(?:хуй|херн|бля|ебан|пидор|пидарас|тупы|тупо|короч|чото|типо|фигн|чува|чел$)/.test(word)
  ).slice(0,12)
}

function wordQuality(facts: Set<string>, term: string) {
  if(facts.has(term)) return 1
  if(term.length<4) return 0
  let fuzzy=false
  for(const word of facts) {
    if(word.startsWith(term)) return .85
    if(!fuzzy && nearWord(term,word)) fuzzy=true
  }
  return fuzzy ? .7 : 0
}

type SearchMovie = {
  type?:string; nameCandidate?: boolean; id?: number; title: string; original?: string; year?: number | null; description?: string
  episodeMatch?: string; actors?: string; directors?: string; country?: string; genres?: string[]
}

export function isExternalTitleQuery(query: string) {
  const text = query.trim()
  return /^(?:(?:imdb\s*:\s*)?tt\d{7,10}|tmdb\s*:\s*[1-9]\d{0,11})$/i.test(text) ||
    /^https?:\/\/(?:www\.)?(?:imdb\.com\/title\/tt\d{7,10}(?=[/?#]|$)|themoviedb\.org\/(?:movie|tv)\/[1-9]\d{0,11}(?=[-/?#]|$))/i.test(text)
}

const contentDomains = new Set(['kinopoisk.ru', 'brogiro.top', 'brogiro.cfd', 'kinokino.vip'])

export function getContent(value: string) {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || !contentDomains.has(url.hostname.replace(/^www\./, ''))) return null
    const match = url.pathname.match(/^\/(film|series)\/([1-9]\d{0,11})(?:\/|$)/)
    return match ? { type: match[1] as 'film' | 'series', id: Number(match[2]) } : null
  } catch { return null }
}

const latin = "qwertyuiop[]asdfghjkl;'zxcvbnm,."
const russian = 'йцукенгшщзхъфывапролджэячсмитьбю'
function switchLayout(query: string) {
  const [from, to] = /[а-яё]/i.test(query) ? [russian, latin] : [latin, russian]
  return Array.from(query.toLowerCase(), ch => to[from.indexOf(ch)] ?? ch).join('')
}
// Only interpret format words at the edges of a title. Keep years in provider queries.
function titleRequest(raw:string) {
  const text=raw.trim()
  if(/^(https?:|imdb:|tmdb:|["«])/i.test(text))return {text}
  const match=text.match(/^(фильм|сериал|movie|series)\s+(.+)$/i) || text.match(/^(.+?)\s+(фильм|сериал|movie|series)$/i)
  if(!match)return {text}
  const first=/^(фильм|сериал|movie|series)$/i.test(match[1])
  const type=/^(сериал|series)$/i.test(match[first?1:2])?'series':'film'
  const name=match[first?2:1].trim()
  if(!/\p{L}/u.test(name)||/^(?:где|про|в котором|который|с |как |для |о |на |без |where |about )/i.test(name))return {text}
  return {text:name,type}
}

export function catalogQuery(raw:string) {
  const text=titleRequest(raw).text
  if(/https?:|^(?:tmdb|imdb)\s*:/i.test(text))return text
  // A long keyboard mash with no vowels is often Russian typed in a Latin layout.
  if(/^[a-z0-9 ,;'[\].]+$/i.test(text)&&/[bcdfghjklmnpqrstvwxz]{5}/i.test(text)){
    const fixed=switchLayout(text)
    const letters=text.replace(/[^a-z]/gi,'')
    const vowels=letters.match(/[aeiouy]/gi)?.length ?? 0
    if(vowels*6<=letters.length && /[аеёиоуыэюя]/.test(fixed))return fixed
  }
  return text
}

const letters = 'a b v g d e zh z i i k l m n o p r s t u f h ts ch sh shch _ y _ e yu ya'.split(' ')
function roman(text: string) {
  return text.replace(/[а-я]/g, c => letters[c.charCodeAt(0)-1072]).replace(/[ _]/g,'')
}
function indexMovie(movie: SearchMovie) {
  const names = [normalize(movie.title),normalize(movie.original || '')].filter(Boolean)
  const title = [...names,movie.year || ''].join(' ').trim()
  const people = normalize([movie.actors,movie.directors,movie.country,...(movie.genres ?? [])].join(' '))
  const description = normalize(movie.description || '')
  return {names,title,people,description,concepts:undefined as number[] | undefined,words:title.split(' '),aliases:names.map(roman),
    facts:new Set(plotTerms([title,people,description].join(' ')))}
}
const indexes = new WeakMap<SearchMovie,ReturnType<typeof indexMovie>>()
function fitsYear(movie: SearchMovie, year?: string) {
  return !year || !movie.year || movie.year===Number(year) || movie.episodeMatch ||
    movie.title.includes(year) || movie.original?.includes(year)
}

export function searchMovies<T extends SearchMovie>(items: T[], query: string, learned: readonly number[] = []): T[] {
  const request=titleRequest(query)
  const text=normalize(request.text)
  if (!text) return items
  const terms = text.split(' ')
  const requestedYear=terms.length===1?undefined:terms.find(term => /^(?:19|20)[0-9]{2}$/.test(term))
  const phrase=terms.filter(term=>term!==requestedYear).join(' ')
  const ids = clues(query)
  const hints = suggestedIds(ids, query)
  const story = storyWords(phrase)
  const layout=normalize(switchLayout(request.text)).split(' ').filter(term=>term!==requestedYear).join(' ')
  const joined=roman(phrase)
  const otherLayout = story.length===1 && layout.length>=4 ? storyWords(layout)[0] : undefined
  return items.flatMap(movie => {
    if(request.type && movie.type && movie.type!==request.type)return []
    if (!fitsYear(movie,requestedYear)) return []
    let index=indexes.get(movie)
    if (!index) { index=indexMovie(movie); indexes.set(movie,index) }
    const {names,title,words,people,description,facts,aliases}=index
    const yearPenalty=requestedYear&&!movie.year?3:0
    if (names.includes(text) || names.includes(phrase)) return [{movie,score:-5+yearPenalty}]
    if (layout.length>=3 && names.includes(layout)) return [{movie,score:-3+yearPenalty}]
    if (joined.length>=4 && aliases.includes(joined)) return [{movie,score:-2+yearPenalty}]
    if (movie.episodeMatch) return [{movie,score:-1}]
    if (title.includes(text)) return [{movie,score:0}]
    if (layout.length>=3 && names.some(name=>name.includes(layout)) ||
        joined.length>=3 && aliases.some(alias=>alias.includes(joined))) return [{movie,score:1}]
    if (phrase.length>=3 && people.includes(phrase)) return [{movie,score:7}]
    let score = 0, titleMatches = true
    for (const term of terms) {
      if (words.some(w => w.includes(term))) continue
      if (term.length < 4 || term.length > 40) { titleMatches = false; break }
      const limit = term.length >= 7 ? 2 : 1
      const closest = Math.min(...words.filter(w => w.length >= term.length - limit).map(w => distance(term, w.slice(0, term.length))))
      if (closest > limit) { titleMatches = false; break }
      score += closest + 1
    }
    if (titleMatches) return [{ movie, score }]
    if (movie.id && learned.includes(movie.id)) return [{movie,score: 9 + learned.indexOf(movie.id)}]
    if (phrase.length>=4 && description.includes(phrase)) return [{movie,score:18}]
    if (ids.length || hints.length) {
      const id = movie.id ?? hintedTitle(movie.title, movie.year)
      if (id && hints.includes(id)) return [{movie,score: 13}]
      const tags = index.concepts ??= clues(title+' '+description)
      const hits = ids.filter(n=>tags.includes(n)).length
      if (ids.length === 1 && story.length===1 && hits===1 && !facts.has(story[0])) return [{movie,score:24}]
      if (hits >= Math.max(2,Math.ceil(ids.length*.55))) return [{movie,score: 20 - 5*hits/ids.length}]
    }
    if (!story.length) return []
    if (story.length === 1) {
      const quality = wordQuality(facts,story[0])
      if (quality) return [{movie,score: 30 - 9 * quality}]
      return otherLayout && facts.has(otherLayout) ? [{movie,score:26}] : []
    }
    const required = Math.max(2, Math.ceil(story.length * .5))
    let hits = 0, weight = 0
    for (let i=0;i<story.length;i++) {
      const quality = wordQuality(facts,story[i])
      if (quality) { hits++; weight+=quality }
      if (hits+story.length-i-1<required) return []
    }
    return [{movie,score: 30 - 8 * weight/story.length}]
  }).sort((a, b) => a.score - b.score).map(result => result.movie)
}

export function mergeSearchResults<T extends SearchMovie & { id: number }>(local: T[], remote: T[], query: string, learned: readonly number[] = []): T[] {
  const request=titleRequest(query)
  const year=normalize(request.text).split(' ').find(term=>/^(?:19|20)[0-9]{2}$/.test(term))
  const merged=new Map(local.map(movie=>[movie.id,movie]))
  for (const movie of remote) {
    const known=merged.get(movie.id)
    merged.set(movie.id,known ? {...known,...movie,description:movie.description||known.description,
      actors:movie.actors||known.actors,directors:movie.directors||known.directors,
      year:movie.year||known.year,genres:movie.genres?.length?movie.genres:known.genres} : movie)
  }
  const ranked=searchMovies([...merged.values()],query,learned)
  const found=new Set(ranked.map(movie=>movie.id))
  for(const item of remote) {
    const movie=merged.get(item.id)!
    if(request.type && movie.type && movie.type!==request.type)continue
    if(!item.nameCandidate && !found.has(movie.id) && fitsYear(movie,year)) { ranked.push(movie);found.add(movie.id) }
  }
  return ranked
}
