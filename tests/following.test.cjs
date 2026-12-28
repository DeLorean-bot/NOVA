const test=require('node:test')
const assert=require('node:assert/strict')
const {candidates,latestEpisode,update}=require('../electron/following.cjs')
const {episodeLabel}=require('../electron/playback.cjs')
const {findPlotMovies}=require('../electron/plot-lookup.cjs')
test('automatic release tracking baselines once, ignores reruns and persists across restart',()=>{
  const movie={id:1,type:'series'}
  const film={id:2,type:'film'}
  const state={favorites:[movie,film,{id:3,type:'film'}],history:[movie],releases:[{id:3}]}
  assert.deepEqual(candidates(state,100),[movie,film])
  const episode=n=>({number:100000+n,episode:n,season:1})
  assert.equal(update(state,movie,episode(2),100),undefined)
  assert.equal(update(state,film,{available:false},100),undefined)
  assert.deepEqual(candidates(state,200),[])
  const restored=JSON.parse(JSON.stringify(state))
  assert.ok(update(restored,movie,episode(3),300).unread)
  assert.equal(update(restored,movie,episode(2),400),undefined)
  assert.equal(update(restored,movie,episode(3),500),undefined)
  assert.ok(update(restored,film,{available:true},600).unread)
  assert.equal(restored.activity.length,2)
})
test('episode alerts ignore specials and future broadcasts',async()=>{
 const data=await latestEpisode('tt0903747',async url=>url.includes('lookup')?{id:1}:[
  {number:7,season:2,airstamp:'2020-01-01'},{number:8,season:2,airstamp:'2999-01-01'},
  {number:null,season:3,airstamp:'2020-02-03'}])
 assert.deepEqual(data,{number:200007,episode:7,season:2})
})
test('non-API players require unambiguous season and episode labels',()=>{
 for(const text of ['Название S02E04','Сезон 2 · Серия 4','2 сезон, 4 серия'])assert.deepEqual(episodeLabel(text),{season:2,episode:4})
 for(const text of ['2024','4 серия','S00E00','1080p'])assert.equal(episodeLabel(text),undefined)
})
test('scene search resolves episode to parent and season, preserving year',async()=>{
 const claim=(value,ordinal)=>[{mainsnak:{datavalue:{value}},qualifiers:{P1545:[{datavalue:{value:ordinal}}]}}]
 const json=async url=>url.includes('wikipedia')?{query:{pages:[{pageprops:{wikibase_item:'Q1'}}]}}:{entities:{
 Q1:{claims:{P4908:claim({id:'Q2'},'4'),P179:claim({id:'Q3'}),P577:claim({time:'+2020-01-01'})}},
 Q2:{claims:{P179:claim({id:'Q3'},'2')}},
 Q3:{claims:{P345:claim('tt1234567'),P580:claim({time:'+2015-01-01'})}}}}
 const run=q=>findPlotMovies(q,json,m=>({id:m.imdb}))
 const result=await run('встреча в лесу 2020')
 assert.equal(result[0].episodeMatch,'Сезон 2 · Серия 4 · 2020')
 assert.deepEqual(await run('встреча в лесу 2021'),[])
})
