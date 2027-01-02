import type { Movie, Taste, TitleScore } from './types'
import { allowedSuggestion, genreKey, tasteModel } from './taste.ts'
import { mergeSearchResults, storyWords } from './search.ts'

type Rule = {
  match: RegExp
  label: [string,string]
  genres: string
  avoid?: string
  theme?: RegExp
  titles?: string[]
  social?: boolean
}
const rules: Rule[] = [
  {match:/с *друз|с *кореш|с *пацан|компани[ея]й|с *ребят|на вечеринк|with friends/, label:['С друзьями','With friends'], social:true,
    genres:'комедия боевик приключения криминал', theme:/вечерин|друз|авантюр|ограблен|команд/},
  {match:/день рожден|днюх|день рождень|birthday/,label:['День рождения','Birthday'],social:true,genres:'комедия приключения семейный',theme:/рождени|праздник|вечерин|друз/},
  {match:/дожд|пасмурн|снег за окном|rainy/,label:['Уютный вечер','Cozy evening'],social:true,genres:'мелодрама фэнтези детектив семейный комедия',theme:/загад|книг|путешеств|домик/},
  {match:/на свидан|с *девушк|с *парнем|вдвоем|романтик|date night/, label:['Вдвоём','Date night'], social:true,
    genres:'мелодрама комедия', theme:/влюб|любов|свидани/},
  {match:/с *детьми|с *ребенком|всей семьей|с *семьей|family night|with kids/, label:['Семейный вечер','Family night'], social:true,
    genres:'семейный мультфильм приключения', avoid:'ужасы триллер криминал военный'},
  {match:/поржать|порж[еа]м|посме|смешн|угарн|весел|хохот|поднять настроение|рассмеш|funny|laugh/, label:['Посмеяться','Laughs'],
    genres:'комедия', theme:/юмор|нелеп|курьез|весел|смешн/},
  {match:/грустно|тоскливо|тоска на душе|приуныл|feeling sad/,social:true,label:['Грустно','Feeling sad'],genres:'комедия семейный приключения мелодрама',theme:/добр|надежд|второй шанс|начать заново|мечт|радост/},
  {match:/одиноко|не хватает общения|скучаю по друз|feeling lonely/,social:true,label:['Одиноко','Feeling lonely'],genres:'комедия мелодрама семейный',theme:/дружб|друз|подруг|подруж|сближа|нашли друг друга|обретает семью/},
  {match:/устал|после работ|отдохн|расслаб|легк|уютн|хреново|паршиво|выгор|настроение (?:дерьмо|говно|так себе|плохое)|на душе|плохое настроение|выключить мозг|cozy|relax|feeling down/,
    label:['Отдохнуть','Unwind'], genres:'комедия семейный приключения мелодрама мультфильм',avoid:'ужасы триллер военный',theme:/добр|дружб|отпуск|каникул/},
  {match:/поплака|прорыда|до слез|грустн(?:ый|ая|ое|ую)|душераздира|tearjerker|want to cry/,label:['Поплакать','Tearjerkers'],genres:'драма мелодрама',theme:/потер|разлук|прощан|трагед/},
  {match:/страшн|ужас[ыо]|пугать|испуг|побоять|жутк|хоррор|ужастик|страха|scary|horror/,label:['Пощекотать нервы','Scary'],genres:'ужасы триллер',theme:/призрак|демон|проклят|мистик/},
  {match:/напряж|держал.{0,5}в |поломать голову|загад|поворот|расследован|мозг взор|запутан|mind.?bend|suspense/,label:['Интрига','Suspense'],genres:'детектив триллер криминал',theme:/тайн|загад|исчез|расслед/},
  {match:/драйв|экш[ео]н|адреналин|погони|взрыв|зрелищн|скучно|adrenaline/,label:['Драйв','Action'],genres:'боевик приключения',theme:/погон|гонк|скорост|перестрел/},
  {match:/вдохнов|мотиваци|не сдаваться|мотивиру|inspir|motivat/,label:['Вдохновиться','Inspiration'],genres:'биография спорт драма',theme:/мечт|преодол|чемпион|соревн/},
  {match:/космос|космич|планет|space travel/,label:['Космос','Space'],genres:'фантастика приключения',theme:/космо|планет|галактик|астронавт|марс|межзвезд|интерстеллар|марсианин/,titles:['Интерстеллар','Марсианин']},
  {match:/новогод|новый год|рождеств|christmas/,label:['Новогодние истории','Holiday stories'],genres:'семейный комедия',theme:/новогод|новый год|рождеств|дед мороз|один дома|клаус|christmas|санта.?клаус/,titles:['Один дома','Клаус']},
  {match:/кибер ?п[ау]нк|cyber ?punk|найт.?сити|night city/,label:['Киберпанк','Cyberpunk'],genres:'фантастика аниме',theme:/кибер|неон|андроид|искусственн.{1,6}интеллект|виртуальн|имплант|антиутоп|мегакорпор|репликант|бегущий по лезвию|призрак в доспехах|видоизмененный углерод|cyberpunk/,titles:['Бегущий по лезвию 2049','Призрак в доспехах']},
  {match:/сталкер|s\.?t\.?a\.?l\.?k\.?e\.?r|метро 203|fallout|фоллаут|last of us|постапокал/,label:['После катастрофы','After the collapse'], genres:'фантастика триллер',theme:/зон[аеуы] отчуждения|радиац|пустош|апокалип|заражен|эпидеми|ядерн|бункер|зомби|выжив/,titles:['Одни из нас','Книга Илая']},
  {match:/ведьмак|witcher|элден ринг|elden ring|скайрим|skyrim|dark souls/,label:['Тёмное фэнтези','Dark fantasy'],genres:'фэнтези приключения',theme:/чудовищ|магия|дракон|рыцар|королевств|ведьм|колдун/,titles:['Ван Хельсинг','Властелин колец']},
  {match:/gta|гта|grand theft auto/,label:['Криминальные авантюры','Crime capers'],genres:'криминал боевик',theme:/ограблен|бандит|автоугон|мафи|криминал/,titles:['Малыш на драйве','Большой куш']},
  {match:/red dead|rdr *2|рдр *2/,label:['Дикий Запад','Wild West'],genres:'вестерн',theme:/ковбо|дикий запад|шериф|стрелок/,titles:['Джанго освобождённый','Омерзительная восьмёрка']},
]
const exclusions: [RegExp,string][] = [
  [/ужас|страш|ужаст|хоррор|horror|scary/,'ужасы'],[/комед|смешн|comedy/,'комедия'],
  [/триллер|thriller/,'триллер'],[/боевик|action/,'боевик'],[/драм|грустн|drama/,'драма'],
  [/романтик|мелодрам|romance/,'мелодрама'],[/мульт|animation/,'мультфильм'],
  [/фантаст|sci-fi/,'фантастика'],[/военн|войн/,'военный'],[/кримин/,'криминал'],
]
const norm = (text:string) => text.toLowerCase().replace(/ё/g,'е').trim()
export function moodIntent(query:string) {
  const text = norm(query)
  if (!text || /https?:|^["«]|^\d+$/.test(text)) return
  const blocked = new Set<string>()
  const positive = text.replace(/без ([а-я-]+)(?: и |, *)([а-я-]+)/g,(full,a,b)=>
    exclusions.some(([re])=>re.test(b)) ? 'без '+a+' без '+b : full).replace(/(?:^|\s)(?:без|не хочу|только не|не|no|without)\s+([а-яa-z-]+)/g,(phrase,word)=>{
    const key = word.includes('мелодрам') ? 'мелодрама' : exclusions.find(([re])=>re.test(word))?.[1]
    if (!key) return phrase
    blocked.add(key)
    return ' '
  })
  const reference = positive.match(/(?:похож\S* на|в духе|(?:фильм|сериал) как|в стиле|как в игре|играл[аи]? в|прош[ео]л игру|после игры в|поиграл[аи]? в|similar to|like the game|played)\s+(.{2,80})/i)?.[1]?.split(/[,!?]/)[0].replace(/[«»"]/g,'').trim()
  const cues = rules.filter(rule=>rule.match.test(positive))
  const themed = cues.find(r=>r.titles)
  if (!reference && !cues.some(c=>c.social) && /^(?:киберп[ау]нк|сталкер|ведьмак|метро 2033|фоллаут|одни из нас|fallout|cyberpunk|witcher)$/.test(text)) return
  const requested = /хочу|посовет|подбер|настроени|мне |на вечер|посмотреть|что глянуть|после |как в |сегодня|need a|looking for|want to cry|relax after work/.test(text)
  if (!reference && !requested && !blocked.size && !cues.some(r=>r.social) &&
      !/поржать|поплакать|посмеяться|грустно|хреново|одиноко|тоскливо|выгорел|устал|скучно|новый год|новогодн|отдохнуть|расслабиться|побояться|поломать голову|feeling down/.test(text)) return
  const genres = exclusions.filter(([re,key])=>re.test(positive) && !blocked.has(key) &&
    !(key==='драма' && (positive.includes('мелодрам') || positive.includes('грустно'))) && !(key==='ужасы' && /страшн/.test(positive) && !/ужас|хоррор/.test(positive))
  ).map(([,key])=>key)
  if (!cues.length && !reference && !genres.length && !blocked.size) return
  const examples = cues.some(c=>c.label[1]==='Tearjerkers') ? ['Зелёная миля','Хатико: Самый верный друг'] :
    cues.some(c=>c.label[1]==='Feeling lonely') ? ['1+1','Стажёр'] :
    cues.some(c=>c.label[1]==='Feeling sad') ? ['Невероятная жизнь Уолтера Митти','Приключения Паддингтона'] : []
  const family = cues.some(r=>r.genres.startsWith('семейный мультфильм'))
  const type = /без сериал|только фильм/.test(text) ? 'film' : /без фильм|только сериал/.test(text) ? 'series' :
    /сериал/.test(positive) ? 'series' : /фильм/.test(positive) ? 'film' : undefined
  const year = Number(text.match(/(?:^|\s)((?:19|20)\d{2})(?:\s|$)/)?.[1])
  return {cues,blocked,genres,examples,reference:themed ? undefined : reference, family,type,year,
    titles:themed?.titles ?? (reference ? [reference] : []),
    label:(en:boolean)=>[...cues.map(r=>r.label[en?1:0]),...(reference && !themed ? [reference] : [])].join(' · ') || (en?'For your mood':'Под настроение')}
}

type Viewer = {history:Movie[];favorites:Movie[];taste:Taste;scores:Record<number,TitleScore>}
export function viewerSearch(local:Movie[],remote:Movie[],query:string,learned:readonly number[],viewer:Viewer) {
  const intent = moodIntent(query)
  if (!intent) return mergeSearchResults(local,remote,query,learned)
  const {cues,genres,blocked,reference,year,family,type} = intent
  const pool = [...new Map([...local,...remote].map(m=>[m.id,m])).values()]
  const source = reference && (pool.find(m=>[m.title,m.original].some(name=>norm(name || '')===reference))
    ?? pool.find(m=>reference.length>=6 && [m.title,m.original].some(name=>norm(name||'').replace(/[аяиыуе]$/, '')===reference.replace(/[аяиыуе]$/, ''))))
  const tags = source ? source.genres.map(genreKey) : []
  const words = new Set(source ? storyWords(source.description||'').filter(w=>w.length>4) : [])
  const remoteIds = new Set(remote.map(m=>m.id))
  const cuesWithGenres = cues.map(cue=>({...cue, keys:cue.genres.split(' '),excluded:cue.avoid?.split(' ')}))
  const profile = tasteModel(viewer.history,viewer.favorites,viewer.taste,viewer.scores)
  const watched = new Set(viewer.history.filter(m=>m.completed).map(m=>m.id))
  const explicit = cues.some(r=>!r.social) || genres.length>0
  const cry = cues.some(c=>c.label[1]==='Tearjerkers')
  const examples = intent.examples.map(norm)
  const comfort = cues.some(r=>r.label[1]==='Feeling sad'||r.label[1]==='Feeling lonely')
  return pool.flatMap(movie=>{
    if (movie===source || !allowedSuggestion(movie,viewer.taste,false) || (type && movie.type!==type) || (year && movie.year!==year)) return []
    const keys = movie.genres.map(genreKey)
    if (cry && !keys.some(g=>g==='драма'||g==='мелодрама')) return []
    if (comfort && !explicit && keys.some(k=>['ужасы','триллер','военный'].includes(k))) return []
    if (keys.some(k=>blocked.has(k))) return []
    if (family && (!keys.some(g=>g==='семейный'||g==='мультфильм') || !(parseInt(movie.age,10)<=12))) return []
    const text = norm([movie.title,movie.original,movie.description].join(' '))
    let score = examples.includes(norm(movie.title)) ? 9 : 0
    for (const cue of cuesWithGenres) {
      const hit = keys.filter(k=>cue.keys.includes(k)).length
      const thematic = cue.theme?.test(comfort || cry ? norm(movie.description || '') : text)
      if (cue.titles && !thematic) return []
      if (!cue.social && !thematic && !hit) return []
      if (keys.some(k=>cue.excluded?.includes(k))) return []
      score += ((hit?4+hit:0)+(thematic?5:0)) * (explicit && cue.social ? .35 : 1)
    }
    if (genres.length) {
      if (!genres.some(key=>keys.includes(key))) return []
      score+=5
    }
    if (reference) {
      const shared = keys.filter(k=>tags.includes(k)).length
      const sameWorld = text.includes(reference)
      if (!sameWorld && !shared && (source || !remoteIds.has(movie.id))) return []
      score += shared*3 + (sameWorld?6:0) + storyWords(text).filter(w=>words.has(w)).length*2
    }
    if (!score && (cues.length || !blocked.size)) return []
    score += Math.min(2,Math.max(-2,profile.affinity(movie)*.25)) + (movie.rating||5)*.4
    if (watched.has(movie.id)) score-=4
    if (learned.includes(movie.id)) score+=2
    return [{movie,score}]
  }).sort((a,b)=>b.score-a.score).slice(0,48).map(entry=>entry.movie)
}

export async function moodCandidates(intent:NonNullable<ReturnType<typeof moodIntent>>,
  search:(term:string)=>Promise<{movies:Movie[]}>, load:(type:'films'|'series')=>Promise<{movies:Movie[]}>) {
  // Only send titles or a catalogue page request, never the mood sentence.
  const tasks = intent.titles.length ? intent.titles.map(search) :
    (['films','series'] as const).filter(t=>!intent.type || t===(intent.type==='film'?'films':'series')).map(load)
  if(!intent.titles.length && intent.type!=='series')tasks.push(...intent.examples.map(search))
  const results = await Promise.allSettled(tasks)
  return {movies:results.flatMap(r=>r.status==='fulfilled'?r.value.movies:[]),nextPage:null}
}
