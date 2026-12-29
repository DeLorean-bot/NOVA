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
const plotFiller = new Set(normalize('что где как когда который которая которые чтобы про это там все фильм фильме кино сериал сюжете история помню очень найти ищу меня потом один одна отзыв отзыве отзывах рецензия рецензии пишут писали критики the and about movie film series where which that then this from with remember review reviews critics').split(' '))

function plotTerms(text: string) {
  return [...new Set(text.split(' ').filter(word => word.length >= 3 && !plotFiller.has(word)).map(word => {
    const stem = word.replace(/(?:иями|ами|ями|ого|ему|ому|ыми|ими|ать|ить|ять|ает|яет|ают|яют|ется|атся|ятся|ах|ях|ой|ий|ая|ые|ие|ов|ев|а|я|ы|и|е|у|ю)$/u, '')
    return stem.length >= 4 ? stem : word
  }))]
}

type SearchMovie = {
  title: string; original?: string; year?: number | null; description?: string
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
  return normalize(Array.from(query.toLowerCase(), ch => to[from.indexOf(ch)] ?? ch).join(''))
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
  return {names,title,people,description,words:title.split(' '),aliases:names.map(roman),
    facts:new Set(plotTerms([title,people,description].join(' ')))}
}
const indexes = new WeakMap<SearchMovie,ReturnType<typeof indexMovie>>()
function fitsYear(movie: SearchMovie, year?: string) {
  return !year || !movie.year || movie.year===Number(year) || movie.episodeMatch ||
    movie.title.includes(year) || movie.original?.includes(year)
}

export function searchMovies<T extends SearchMovie>(items: T[], query: string): T[] {
  const text = normalize(query)
  if (!text) return items
  const terms = text.split(' ')
  const requestedYear=terms.find(term => /^(?:19|20)[0-9]{2}$/.test(term))
  const phrase=terms.filter(term=>term!==requestedYear).join(' ')
  const story=plotTerms(phrase)
  const layout=switchLayout(query).split(' ').filter(term=>term!==requestedYear).join(' ')
  const joined=roman(phrase)
  return items.flatMap(movie => {
    if (!fitsYear(movie,requestedYear)) return []
    let index=indexes.get(movie)
    if (!index) { index=indexMovie(movie); indexes.set(movie,index) }
    const {names,title,words,people,description,facts,aliases}=index
    if (names.includes(text) || names.includes(phrase)) return [{movie,score:-2}]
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
    if (phrase.length>=4 && description.includes(phrase)) return [{movie,score:18}]
    if (story.length < 2) return []
    const matches = story.filter(term => facts.has(term)).length
    return matches >= Math.max(2, Math.ceil(story.length * .5))
      ? [{ movie, score: 30 - 8 * matches / story.length }] : []
  }).sort((a, b) => a.score - b.score).map(result => result.movie)
}

export function mergeSearchResults<T extends SearchMovie & { id: number }>(local: T[], remote: T[], query: string): T[] {
  const year=normalize(query).split(' ').find(term=>/^(?:19|20)[0-9]{2}$/.test(term))
  const merged=new Map(local.map(movie=>[movie.id,movie]))
  for (const movie of remote) {
    const known=merged.get(movie.id)
    merged.set(movie.id,known ? {...known,...movie,description:movie.description||known.description,
      actors:movie.actors||known.actors,directors:movie.directors||known.directors,
      year:movie.year||known.year,genres:movie.genres?.length?movie.genres:known.genres} : movie)
  }
  const ranked=searchMovies([...merged.values()],query)
  const found=new Set(ranked.map(movie=>movie.id))
  for(const item of remote) {
    const movie=merged.get(item.id)!
    if(!found.has(movie.id) && fitsYear(movie,year)) { ranked.push(movie);found.add(movie.id) }
  }
  return ranked
}
