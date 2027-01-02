// Stable concept IDs are also the wire vocabulary. Append only.
const concepts = [
  /^(?:карточн|картеж|картами|карточк|карты$|карт[ау]$|покер|шулер|cards?$|poker)/,
  /^(?:фокус$|фокусн|фокус[ыао]|иллюзионист|магич|трюк|магия|magician|illusionist|trick)/,
  /^(?:шоу|выступа|представлени|зрител|сцен[аеуы]|гастрол|публик|концерт|show$|stage|audience)/,
  /^(?:обман|обдур|разводят|разводил|надува|мошен|афер|кидали|кидают|наеб|развел|разводк|жули|scam|fraud|deceiv|swindl)/,
  /^(?:ограб|граб[яиуе]|вору|крад|похища|краж|украл|налетчик|heist|robbe|steal)/,
  /^(?:банк[аеиуо]?$|банков|хранилищ|сейф|bank$|vault)/,
  /^(?:сон$|сн[ыауе]$|снах|сновид|подсозн|спят|спит$|dream)/,
  /^(?:внедр|проник|залез|залаз|влез|попада|проника|implant|infiltrat)/,
  /^(?:иде[яиюй]|мысл|сознани|разум|idea|mind)/,
  /^(?:космо|астронавт|звездолет|space|astronaut)/,
  /^(?:врем[ея]|прошло[ем]|будуще|time$|future|past$)/,
  /^(?:дыр[ауые]|червоточ|кротов|wormhole|blackhole)/,
  /^(?:петл|повторя|заново|снова|зацикл|loop|repeat)/,
  /^(?:день|дня$|днем|утро|day$|morning)/,
  /^(?:тюр[ьм]|зон[аеуы]$|заключенн|колони[ия]|prison|jail)/,
  /^(?:сбега|сбеж|побег|выбира[ею]|бежит|бегут|escape)/,
  /^(?:брат|brother)/,
  /^(?:зомби|мертвец|нежит|ходяч|zombie|undead)/,
  /^(?:вирус|зараж|пандем|эпидем|infect|virus)/,
  /^(?:остров|island)/,
  /^(?:самолет|авиакатастроф|авар|крушен|разбил|crash|plane)/,
  /^(?:динозавр|ящер|тираннозавр|dinosaur)/,
  /^(?:парк[аеу]?$|аттракцион|park$)/,
  /^(?:робот|андроид|машин[ыа]|киборг|robot|android)/,
  /^(?:симуляц|виртуал|матриц|ненастоящ|simulation|virtual)/,
  /^(?:убийц|маньяк|киллер|убива|убил|убийств|killer|murder)/,
  /^(?:расслед|детектив|следоват|сыщик|ищут|полиц|копы|detective|police)/,
  /^(?:исчез|пропа[влж]|потерял|missing|disappear)/,
  /^(?:ребен|детей|дети$|доч[ьк]|сына?$|child|daughter|kids?$)/,
  /^(?:супергер|способност|сверхсил|superhero|powers)/,
  /^(?:пира[т]|pirate)/,
  /^(?:корабл|судн|мор[яе]|океан|ship$|ocean)/,
  /^(?:гонк|гонщик|тачк|автомобил|машин[еау]|racing|cars?$)/,
  /^(?:путешеств|перемещ|возвращ|отправля|travel|return)/,
  /^(?:марс$|марсе|марсиан|mars$)/,
  /^(?:выжив|остался|застря|одинок|surviv|alone)/,
  /^(?:богат|миллион|миллиард|богач|rich$|wealth)/,
  /^(?:бедн|нищ|безработ|poor$)/,
  /^(?:школ|ученик|учат|учится|school)/,
  /^(?:волшеб|колдун|чароде|маг[иу]?$|заклинан|wizard|magic$)/,
  /^(?:музык|певиц|певец|гитар|пианист|музыкант|singer|music)/,
  /^(?:спорт|турнир|чемпион|соревнов|олимпиад|sport|champion)/,
  /^(?:бокс|ринг|единобор|бойц|боец|boxer|boxing)/,
  /^(?:футбол|голкипер|вратар|football|soccer)/,
  /^(?:памят|амнез|забыва|вспомина|memory|amnesia)/,
  /^(?:двойник|близнец|клон|clone|twin)/,
  /^(?:дракон|dragon)/,
  /^(?:корол|принцес|рыцар|замок|замке|kingdom|knight)/,
  /^(?:врач|доктор|медик|хирург|больниц|клиник|doctor|hospital)/,
  /^(?:судья|судеб|адвокат|прокурор|lawyer|court)/,
  /^(?:шпион|разведчик|спецагент|агент|spy|agent)/,
  /^(?:мафи|бандит|гангстер|картел|мафиоз|gangster|mafia)/,
  /^(?:поезд|вагон|железнодор|экспресс|train)/,
  /^(?:лесу|леса|лес$|чащ|джунгл|forest|jungle)/,
  /^(?:гор[аыеу]$|горах|альпинист|вершин|mountain|climb)/,
  /^(?:снег|ледник|зим[аеыу]|мороз|snow|winter)/,
  /^(?:акул|shark)/,
  /^(?:призрак|привиден|духи$|полтергейст|ghost)/,
  /^(?:вампир|дракул|vampire)/,
  /^(?:свадьб|жених|невест|женить|wedding)/,
  /^(?:собак|пес$|пса$|щен|dog$|puppy)/,
  /^(?:кошк|кот$|кота$|котен|cat$|kitten)/,
  /^(?:пришел|инопланет|нло$|марсианин|alien)/,
  /^(?:хакер|компьютер|программист|кибер|hacker|computer)/,
]
export function clues(text: string) {
  if (/https?:|^\s*(?:tmdb|imdb)\s*:/i.test(text)) return []
  const words = text.toLowerCase().replace(/ё/g,'е').match(/[a-zа-я]+/g) ?? []
  const found: number[] = []
  concepts.forEach((pattern,id) => { if (words.some(word => pattern.test(word))) found.push(id+1) })
  return found
}

// Require multiple independent details. A single vague clue is never a title.
const hints: [number, number, string, number[]][] = [
  [522892,2013,'Иллюзия обмана',[1,2,3,4,5,6]],
  [447301,2010,'Начало',[7,8,9]],
  [258687,2014,'Интерстеллар',[10,11,12]],
  [527,1993,'День сурка',[13,14]],
  [326,1994,'Побег из Шоушенка',[15,16]],
  [1043758,2019,'Паразиты',[37,38]],
  [301,1999,'Матрица',[24,25]],
  [841700,2015,'Марсианин',[35,36]],
]
export function suggestedIds(ids: number[], query: string) {
  const year = query.match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/)?.[1]
  // A vague deception story suggests a range of films, never one definite answer.
  if (ids.length===1 && ids[0]===4 && /(?:людей|наро[дт]|всех|people|everyone)/i.test(query)) {
    return [[522892,2013],[9208,1988]].filter(([,y])=>!year || y===+year).map(([id])=>id)
  }
  return hints.filter(([id,y,,tags]) => {
    if (year && y !== +year) return false
    if (id===522892 && !ids.some(c=>c===1 || c===2 || c===3)) return false
    return tags.filter(c=>ids.includes(c)).length >= Math.max(2,Math.ceil(ids.length*.6))
  }).map(([id])=>id)
}
export function hintedTitle(title: string, year?: number|null) {
  return hints.find(([,y,name])=>name===title && (!year || year===y))?.[0]
}
export function clueKey(ids: number[]) {
  return ids.length >= 2 && ids.length <= 8 ? ids.join('-') : ''
}

// Use the most recent selection on ties. Non-concept keys stay local and exact.
export function nearestClue(entries:[string,number][],key:string) {
  if (!key) return
  const topics = new Set(key.split('-'))
  let best = 0
  let id:number|undefined
  for(const [tag,movie] of entries){
    if(tag===key)return movie
    if(tag.startsWith('word:'))continue
    const prior=tag.split('-')
    const common=prior.filter(t=>topics.has(t)).length
    const match=2*common/(prior.length+topics.size)
    if(common>=2 && match>=.65 && match>best){best=match;id=movie}
  }
  return id
}
