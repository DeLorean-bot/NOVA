const { movieId } = require('./core.cjs');

const filler = new Set(('что где когда который которая которые чтобы про это там как все фильм фильме кино сериал сюжете история помню очень найти ищу меня потом один одна ' +
  'чё че чёт чот чота чета чото чето чтонибудь вроде типа типо короче вообще кароч походу моему какой какая какое какие такой такая такое такие ' +
  'него неё нее ему нему ней них ими тебя себя собой этот эта эти ещё еще вот уже просто был была были было есть какими своими никакая никакой никакое ' +
  'какого ктото откуда куда какбы отзыв отзыве отзывах рецензия рецензии пишут писали критики ' +
  'the and about movie film series where which that then this from with remember review reviews critics some something somehow kinda sort like basically was were who his her him they them there really').split(' '));
const genericRoles = /^(?:человек|люд|мужик|парень|парн[яю]|пацан|мужчин|женщин|девуш|девоч|мальчик|геро[йяюи]|помнит|(?:чел[ау]?|guy|someone|people|person|character|boy|girl|man|woman)$)/u;
const genericActions = /^(?:сид(?:ит|ят|ел)|говор(?:ит|ят|ил)|рассказыва|дела(?:ет|ют|л)|запомни)/u;
const actionEnding = /(?:аться|яться|иться|ается|яется|ится|аются|яются|уют|яют|ется|утся|ются|алась|ались|алось|аеться|яеться|ывать|или|али|ала|ало|ели|ело|ает|яет|ует|вает)$/u;

function plotWords(query) {
  return [...new Set((query.normalize('NFKC').toLowerCase()
    .replace(/\b(?:kind|sort)\s+of\b/g, ' ').match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => word.length >= 3 && word.length <= 40 && !filler.has(word) && !/^(?:хуй|херн|бля|ебан|пидор|пидарас|тупы|тупо|фигн|чувак)/.test(word)))];
}

function cluePriority(word) {
  if (genericRoles.test(word) || genericActions.test(word)) return 0;
  if (/^(?:19|20)\d{2}$/.test(word) || actionEnding.test(word)) return 1;
  return 2;
}

const aliases = [
  [/^(карточн|картеж|шулер)/, 'покер'], [/^(фокусн|фокусы)/,'иллюзионисты'],
  [/^(обман|обдур|наеб|разводят|развел|кидают|мошен)/, 'аферисты'],
  [/^(грабят|ограбили|налет)/,'ограбление'], [/^(сновид|снах|спят)/,'сны'],
  [/^(сбеж|сбега)/,'побег'], [/^тюр/,'тюрьма'], [/^(заново|повторя|зацикл)/,'временная петля'],
  [/^(робот|андроид)/,'робот'], [/^(тачк|машин)/,'автомобиль'],
];
const expandWord = word => aliases.find(([test])=>test.test(word))?.[1] ?? word;

function plotQueries(words, corrected, keywords, russian) {
  const priority = [...new Set(keywords)].sort((a, b) => cluePriority(b) - cluePriority(a));
  const distinctive = priority.filter(word => cluePriority(word) === 2);
  const clues = (distinctive.length >= 3 ? distinctive : priority).slice(0, 4);
  const movie = russian ? 'фильм' : 'film';
  const reception = russian ? '(рецензия OR отзывы OR критика)' : '(review OR reception OR critics)';
  const searches = new Map();
  const include = (terms, weight, suffix = '') => {
    const search = [...terms, suffix].filter(Boolean).join(' ');
    searches.set(search, Math.max(weight, searches.get(search) ?? 0));
  };
  const original = words.slice(0, 12).join(' ');
  const revision = corrected.slice(0, 12).join(' ');
  searches.set(original, revision === original ? 3 : 1.5);
  if (revision !== original) searches.set(revision, 3);
  include(clues, 2.5, movie);
  // Reuse the review slot for vocabulary commonly found in plot summaries.
  const expanded = clues.map(expandWord);
  if (russian && expanded.some((word,i)=>word!==clues[i])) include([...new Set(expanded)], 2, movie);
  else include(clues, 1, reception);
  if (clues.length >= 3) {
    include(clues.slice(0, 2), 2, movie);
    include(clues.slice(-2), 1.5, movie);
  }
  return [...searches];
}

function wikiUrl(host, params) {
  return `https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
}

function claimValue(entity, property) {
  return entity?.claims?.[property]?.find(claim => claim.rank !== 'deprecated' && claim.mainsnak?.datavalue?.value !== undefined)?.mainsnak.datavalue.value;
}

async function findPlotMovies(query, json, findMovie, report = () => {}, correctSpelling) {
  const words = plotWords(query).slice(0, 30);
  if (!words.some(word=>/\p{L}/u.test(word)) || /^https?:\/\//i.test(query)) return [];
  const russian = /\p{Script=Cyrillic}/u.test(query);
  const wikipedia = russian ? 'ru.wikipedia.org' : 'en.wikipedia.org';
  const single = words.length===1
  const searchArticles = async (text, allowCorrection=false) => {
    const body = await json(wikiUrl(wikipedia, {
      action: 'query', generator: 'search', gsrsearch: text,
      gsrwhat: 'text', gsrinfo: 'suggestion', gsrlimit: '12', gsrnamespace: '0', prop: 'pageprops', ppprop: 'wikibase_item|disambiguation',
    }));
    const proposal = body.query?.searchinfo?.suggestion
    if (allowCorrection && !body.query?.pages?.length && typeof proposal==='string' &&
        /^[\p{L}-]{3,40}$/u.test(proposal) && proposal!==text) {
      return searchArticles(proposal + (russian ? ' фильм' : ' film'))
    }
    return (body.query?.pages ?? []).sort((a, b) => a.index - b.index)
      .filter(page => page.pageprops && !Object.hasOwn(page.pageprops, 'disambiguation'))
      .map(page => page.pageprops.wikibase_item).filter(id => /^Q\d+$/.test(id));
  };
  report('description');
  const initial = Promise.allSettled([searchArticles(words.slice(0, 12).join(' '),single)]);
  const spelling = russian && words.length >= 3 && correctSpelling
    ? await correctSpelling(words).catch(() => undefined) : undefined;
  // Search the original word as well as works mentioning it, without
  // assuming a single word must be a character name.
  const [[, firstWeight], ...queries] = single ? [
    [words[0], 1], [russian ? expandWord(words[0])+' фильм' : words[0]+' film',3],
    [words[0]+(russian ? ' сериал' : ' TV series'),2],
  ] : plotQueries(words, spelling?.corrected ?? words, spelling?.keywords ?? words, russian);
  const quotation = query.match(/[«“"]([\p{L}\p{N}\p{P}\s]{12,120})[»”"]/u)?.[1];
  if (quotation) {
    const phrase = (quotation.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 12).join(' ');
    if (phrase.includes(' ')) queries.push([`"${phrase}" ${russian ? 'фильм' : 'film'}`, 3.5]);
  }
  if (!single) report('reviews');
  const [firstPage, otherPages] = await Promise.all([initial, Promise.allSettled(queries.map(([text]) => searchArticles(text)))]);
  const pages = [...firstPage, ...otherPages];
  const weights = [firstWeight, ...queries.map(([, weight]) => weight)];
  if (pages.every(result => result.status === 'rejected')) throw pages[0].reason;
  const scores = new Map();
  pages.forEach((result, index) => {
    if (result.status !== 'fulfilled') return;
    result.value.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + weights[index] / (4 + rank)));
  });
  const ids = [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a)).slice(0, 48);
  if (!ids.length) return [];

  report('matching');
  const { entities } = await json(wikiUrl('www.wikidata.org', { action: 'wbgetentities', ids: ids.join('|'), props: 'claims|labels', languages: 'ru|en' }));
  // Follow a character to its works, or an episode to its series. Never infer
  // coordinates from the page's search rank or the overall episode number.
  const requestedYear = Number(query.match(/\b(?:19|20)\d{2}\b/)?.[0]);
  const linked = new Map();
  const qualifier = statement => statement?.qualifiers?.P1545?.[0]?.datavalue?.value;
  const links = (entity, prop) => (entity?.claims?.[prop] || []).filter(s=>s.rank!=='deprecated' && /^Q\d+$/.test(s.mainsnak?.datavalue?.value?.id));
  for (const id of ids.slice(0,12)) {
    const entity=entities?.[id];
    const season=links(entity,'P4908')[0];
    const series=links(entity,'P179')[0];
    if (season && series) {
      const year=Number(claimValue(entity,'P577')?.time?.slice(1,5));
      if (requestedYear && year && requestedYear!==year) continue;
      const name=entity.labels?.[russian?'ru':'en']?.value || entity.labels?.en?.value;
      const number=qualifier(season);
      const parent=series.mainsnak.datavalue.value.id;
      if(!linked.has(parent)) linked.set(parent,{seasonId:season.mainsnak.datavalue.value.id,number,year,name});
    }
    for (const work of links(entity,'P1441').slice(0,5)) {
      const key=work.mainsnak.datavalue.value.id;
      if(!linked.has(key)) linked.set(key,{});
    }
  }
  const extra=[...new Set([...linked.keys(),...[...linked.values()].map(v=>v.seasonId).filter(Boolean)])].slice(0,50);
  if (extra.length && entities) {
    const more=await json(wikiUrl('www.wikidata.org',{action:'wbgetentities',ids:extra.join('|'),props:'claims|labels',languages:'ru|en'})).catch(()=>null);
    Object.assign(entities,more?.entities);
  }
  const candidates = [...new Set([...linked.keys(),...ids])].flatMap(entityId => {
    const entity = entities?.[entityId];
    if (!entity || links(entity,"P4908").length) return [];
    let id;
    try { id = movieId(claimValue(entity, 'P2603')); } catch {}
    const rawIMDb = claimValue(entity, 'P345');
    const imdb = /^tt\d{7,10}$/.test(rawIMDb) ? rawIMDb : undefined;
    const type = claimValue(entity, 'P4983') ? 'series' : claimValue(entity, 'P4947') ? 'film' : undefined;
    const rawTMDb = claimValue(entity, type === 'series' ? 'P4983' : 'P4947');
    const tmdb = /^[1-9]\d{0,11}$/.test(rawTMDb) ? rawTMDb : undefined;
    const title = entity?.labels?.[russian ? 'ru' : 'en']?.value || entity?.labels?.[russian ? 'en' : 'ru']?.value;
    const date = claimValue(entity, 'P577') || claimValue(entity, 'P580');
    const year = Number(date?.time?.match(/^\+(\d{4})-/)?.[1]);
    const info = linked.get(entityId);
    if(requestedYear && year && !info?.seasonId && year !== requestedYear) return [];
    const seasonEntity=entities[info?.seasonId];
    const ordinal=claimValue(seasonEntity,'P1545') || qualifier(links(seasonEntity,'P179').find(s=>s.mainsnak.datavalue.value.id===entityId));
    const episodeMatch=info?.seasonId ? [ordinal && 'Сезон '+ordinal,info.number && 'Серия '+info.number,info.name,info.year || null].filter(Boolean).join(' · ') : '';
    return id || imdb || tmdb || (title && year) ? [{ id, imdb, tmdb, type, title, year, episodeMatch }] : [];
  });
  const results = await Promise.allSettled(candidates.slice(0, 8).map(async ({episodeMatch,...candidate})=>{
    const movie=await findMovie(candidate);
    return movie && episodeMatch ? {...movie,episodeMatch} : movie;
  }));
  return results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
}

module.exports = { plotWords, findPlotMovies };
