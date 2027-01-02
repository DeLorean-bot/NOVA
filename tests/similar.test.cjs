const {test}=require('node:test')
const assert=require('node:assert/strict')
const {similarPicks,likedSource}=require('../src/similar.ts')
const {EMPTY_TASTE}=require('../src/taste.ts')
const movie=(id,extra={})=>({id,title:'Title '+id,genres:['драма'],type:'film',...extra})
const base=movie(1,{actors:'Иван Петров',directors:'Том Смит',description:'Ограбление банка, фокусники обманывают зрителей.'})
const viewer={history:[],taste:EMPTY_TASTE,scores:{}}
test('shared story, cast and direction count independently of genre',()=>{
  const plot=movie(3,{description:base.description,genres:['комедия']})
  const items=similarPicks(base,[movie(2),plot,movie(4,{actors:'Иван Петров'}),movie(5,{directors:'Том Смит'})],viewer)
  assert.equal(items.length,3)
  assert.ok(!items.some(x=>x.movie.id===2))
  assert.ok(items.find(x=>x.movie===plot).plot)
  assert.ok(items.some(x=>x.actor)&&items.some(x=>x.director))
})
test('no repeat, rated, completed, rejected or hidden picks',()=>{
 const pool=Array.from({length:8},(_,i)=>movie(i+1))
 const items=similarPicks(base,[...pool,movie(8)],{history:[movie(2,{completed:true})],scores:{3:{value:6}},skip:new Set([4]),taste:{...EMPTY_TASTE,hidden:[movie(5)],disliked:[movie(6)],blockedGenres:[]}})
 assert.deepEqual(items.map(x=>x.movie.id),[7,8])
})
test('recent high rating wins until lowered or removed',()=>{
 const v={...viewer,history:[base],scores:{1:{movie:base,value:9},2:{movie:movie(2),value:7}}}
 assert.equal(likedSource(v,movie(2)).id,2)
 v.scores[2].value=5
 assert.equal(likedSource(v,movie(2)).id,1)
 assert.equal(likedSource(viewer,base),undefined)
})
