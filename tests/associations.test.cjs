const {test}=require('node:test')
const assert=require('node:assert/strict')
const {clues,clueKey,suggestedIds}=require('../src/associations.ts')
const {searchMovies,mergeSearchResults}=require('../src/search.ts')
const {findPlotMovies}=require('../electron/plot-lookup.cjs')
const ids=text=>suggestedIds(clues(text),text)
const magic={id:522892,title:'Иллюзия обмана',year:2013}
test('informal associations survive fillers, slang and changed wording',()=>{
  for (const text of ['хуйня с карточниками где они шоу представляют обманывают всех','фокусники грабят банк','на сцене разводят людей','magicians rob a bank']) {
    assert.deepEqual(ids(text),[magic.id])
    assert.equal(searchMovies([magic],text)[0],magic)
  }
  assert.deepEqual(ids('тупые пидорасы обманывают людей'),[522892,9208])
  assert.deepEqual(ids('блин чото происходит'),[])
  assert.deepEqual(ids('обман'),[])
})
test('year, direct links and exact titles take priority',()=>{
  assert.deepEqual(ids('фокусники грабят банк 2016'),[])
  assert.deepEqual(ids('https://example.org/cards/show'),[])
  const exact={id:7,title:'Карточники на шоу'}
  assert.equal(searchMovies([magic,exact],exact.title)[0],exact)
  assert.deepEqual(mergeSearchResults([], [magic], 'фокусники грабят банк 2016'),[])
})
test('semantic matching works with arbitrary descriptions and personal choices',()=>{
  const film={id:55,title:'Пример',description:'Иллюзионисты выступают перед зрителями'}
  const query='короче фокусники устроили шоу'
  assert.equal(searchMovies([film],query)[0],film)
  assert.equal(mergeSearchResults([magic,film],[],query,[55])[0].id,55)
  assert.equal(clueKey(clues(query)),clueKey(clues('иллюзионисты выступают')))
  assert.deepEqual(ids('каждый день повторяется снова'),[527])
  assert.deepEqual(ids('во снах воруют идеи'),[447301])
})
test('article search reuses a query slot for synonyms',async()=>{
  const requests=[]
  await findPlotMovies('фокусники грабят банк',async url=>{
    requests.push(new URL(url).searchParams.get('gsrsearch'))
    return {query:{pages:[]}}
  },async()=>{})
  assert.ok(requests.some(q=>q.includes('иллюзионисты') && q.includes('ограбление')))
})

test('unlisted details match by word stem, partial spelling, keyboard layout and typos',()=>{
  const film={id:123,title:'Тихая гавань',description:'На старом маяке два смотрителя находят радиопередатчик и чемодан с бриллиантами.'}
  for (const query of ['маяк','радиопер','там был чел с бриллиантами','смотритлеь','радиопердатчик','чемодна','vfzr','чемодан радиопреедатчик']) {
    assert.deepEqual(clues(query),[])
    assert.equal(searchMovies([film],query)[0],film,query)
  }
  assert.deepEqual(searchMovies([film],'консерватория'),[])
  assert.deepEqual(searchMovies([film],'где там про фильм'),[])
  assert.equal(mergeSearchResults([film],[],'пеленгатор',[123])[0].id,123)
})
test('an unknown single clue searches both formats and retries an online correction',async()=>{
  const requests=[]
  const movies=await findPlotMovies('аквалнаг',async address=>{
    const q=new URL(address).searchParams.get('gsrsearch')
    if (!q) return {entities:{Q1:{claims:{P345:[{mainsnak:{datavalue:{value:'tt1234567'}}}]}}}}
    requests.push(q)
    if (q==='аквалнаг') return {query:{searchinfo:{suggestion:'акваланг'}}}
    return {query:{pages:q==='акваланг фильм'?[{pageprops:{wikibase_item:'Q1'}}]:[]}}
  },async candidate=>candidate.imdb)
  assert.deepEqual(movies,['tt1234567'])
  assert.ok(requests.includes('аквалнаг сериал'))
  assert.ok(!requests.some(q=>q.includes('персонаж')))
})

test('a provider name hit needs evidence, article results can still match off-page',()=>{
 const noise={id:1,title:'Посторонний фильм',nameCandidate:true}
 const match={id:2,title:'Игрок',description:'Турнир по покеру',nameCandidate:true}
 const article={id:3,title:'История',description:''}
 assert.deepEqual(mergeSearchResults([], [noise,match,article],'карточники').map(m=>m.id),[2,3])
})

test('new shared hints use stable numeric codes in different languages',()=>{
 assert.equal(clueKey(clues('врач потерял память в поезде')),clueKey(clues('doctor missing memory train')))
 assert.equal(clueKey(clues('хакер и пришельцы')),'63-64')
})

test('nearby descriptions reuse the chosen film locally without matching one vague clue',()=>{
 const {nearestClue}=require('../src/associations.ts')
 const saved=[['2-3-5',77],['word:private',78]]
 assert.equal(nearestClue(saved,'2-3-6'),77)
 assert.equal(nearestClue(saved,'2-6'),undefined)
 assert.equal(nearestClue(saved,''),undefined)
})
