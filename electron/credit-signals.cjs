// OCR is noisy on animated title sequences. Match normalized headings, but
// preserve case and word boundaries for people's names.
const headings = [
  'directed by','written and directed by','written directed by','a film by','screenplay by','screen story by','story by','written by','created by','based on the novel by','developed by',
  'starring','also starring','featuring','guest starring','special appearance by','with the participation of','introducing','cast','voice cast','casting by','casting director',
  'produced by','executive producer','executive producers','producer','producers','co producer','co producers','line producer','associate producer','executive produced by','production manager','production supervisor','unit production manager','production assistants',
  'edited by','film editing by','film editor','film editors','editor','editors','picture editor','supervising editor','additional editing by','first assistant editor','assistant editor','assistant editors','editorial department','editorial supervisor','post production supervisor','post production producer','post production coordinator','colorist','digital intermediate colorist','color grading by',
  'music by','original music by','original score by','music composed by','music composed and conducted by','composer','music supervisor','music editor','sound designer','sound design by','sound editor','sound editing by','supervising sound editor','sound mixer','re recording mixer','sound effects editor','foley artist',
  'director of photography','cinematography by','camera operator','director of animation','animation director','animation supervisor','animation by','art director','art direction by','production designer','production design by','set decorator','costume designer','costume design by','costumes by','makeup designer','stunt coordinator','first assistant director','second unit director','title design by','main titles by','visual effects by','special effects supervisor','visual effects supervisor','vfx supervisor','vfx producer','digital supervisor','optical supervisor','roto supervisor','visual effects producer',
  'режиссер','режиссер постановщик','режиссер фильма','режиссура','автор сценария','авторы сценария','сценарий','сценарист','сценарий и постановка','оператор','оператор постановщик','операторская работа','художник постановщик','художник по костюмам','художник по гриму','в ролях','в главных ролях','роли исполняют','роли озвучивали','кастинг директор','продюсер','продюсеры','генеральный продюсер','исполнительный продюсер','креативный продюсер','линейный продюсер','продюсер постпродакшна','режиссер монтажа','режиссеры монтажа','монтаж','монтаж фильма','монтажер','ассистент режиссера монтажа','цветокоррекция','колорист','композитор','музыка','автор музыки','музыкальный редактор','звукорежиссер','звукорежиссер перезаписи','звукооператор','звук','компьютерная графика','визуальные эффекты','супервайзер визуальных эффектов','режиссер анимации','постановщик трюков'
]
const normalize=s=>s.toLowerCase().replace(/ё/g,'е').replace(/[1|]/g,'i').replace(/0/g,'o').replace(/&/g,'and').replace(/[^\p{L}]/gu,'')
const roles=new Set(headings.map(normalize))
const nameKey=s=>normalize(s).replace(/[il]/g,'i')
const aliases=new Set([...roles].map(nameKey))
const isRole=s=>roles.has(normalize(s)) || (normalize(s).length>=7 && aliases.has(nameKey(s)))
function isName(s) {
  if(!s || s.length>58 || isRole(s) || /[!?…,:0-9]/.test(s))return false
  if(/[а-яё]/i.test(s)&&/[a-z]/i.test(s))return false
  const parts=s.split(' ')
  if(parts.length<2 || parts.length>5 || parts.filter(w=>w.length>=3).length<2)return false
  if(/(?:^| )(?:THE|AND|YOU|THIS|THAT|WITH|FROM|FOR|ARE|NOT|HAVE|WAS|NEXT|MOVIE|END|FILM|ТОЛЬКО|КАК|ЭТО|МЫ|ТЫ|НЕ|ЧТО|ФИЛЬМ|КОНЕЦ|ПРОДОЛЖЕНИЕ|БУДЕТ)(?: |$)/i.test(s))return false
  return parts.every(w=>/^(?:\p{Lu}[\p{L}’'.-]*|de|da|von|van|del|la)$/u.test(w))
}
function signals(text){
  const lines=text.normalize('NFKC').split(/\r?\n/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean).slice(0,80)
  const names=new Set(), jobs=new Set()
  for(let i=0;i<lines.length;i++){
    const line=lines[i]
    if(line.length>100)continue
    if(isRole(line)){jobs.add(nameKey(line));continue}
    if(lines[i+1] && isRole(line+' '+lines[i+1])){jobs.add(nameKey(line+lines[++i]));continue}
    const parts=line.split(/[\s:–—]+/u)
    let paired=false
    for(let p=1;p<parts.length && p<=6;p++){
      const left=parts.slice(0,p).join(' '),right=parts.slice(p).join(' ')
      const pair=isRole(left)&&isName(right)?[left,right]:isRole(right)&&isName(left)?[right,left]:null
      if(pair){jobs.add(nameKey(pair[0]));names.add(nameKey(pair[1]));paired=true;break}
    }
    if(!paired && isName(line))names.add(nameKey(line))
  }
  return {jobs,names}
}
function detectText(text,history=[],time=0,movie={}) {
  // Never count two OCR readings of the same card as two different people.
  const now=signals(text)
  const recent=history.filter(s=>time>=s.time && time-s.time<=10)
  const names=new Set(now.names),jobs=new Set(now.jobs)
  for(const s of recent){
    for(const name of s.names)names.add(name)
    for(const job of s.jobs)jobs.add(job)
  }
  history.splice(0,history.length,...recent.slice(-5),{...now,time})
  if(!now.names.size && !now.jobs.size)return false
  if((jobs.size && names.size) || jobs.size>=2)return true
  const known=[movie.actors,movie.directors].filter(Boolean).join(',').split(/[,;]/).map(nameKey)
  if([...now.names].some(n=>known.includes(n)))return true
  // Do not count multiple passes of the same frame as a sequence of names.
  const cards=new Set([...recent,{...now,time}].filter(s=>s.names.size).map(s=>s.time))
  return names.size>=3 && (now.names.size>=3 || cards.size>=3)
}
module.exports={detectText}
