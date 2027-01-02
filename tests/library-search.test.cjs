const test = require('node:test')
const assert = require('node:assert/strict')
const {searchMovies, catalogQuery, mergeSearchResults} = require('../src/search.ts')
const film={id:1,type:'film',title:'Гарри Поттер',year:2001}
const series={id:2,type:'series',title:'Гарри Поттер',year:2026}
const other={...film,id:3,title:'Гарри Поттер и философский камень'}
test('search by title, format and year',()=>{
  assert.deepEqual(searchMovies([film,series],'сериал Гарри Поттер 2026'),[series])
  assert.deepEqual(searchMovies([series,film],'Гарри Поттер фильм'),[film])
  assert.equal(searchMovies([other,film],'гарри поттер')[0],film)
  assert.deepEqual(mergeSearchResults([series],[film],'сериал Гарри Поттер'),[series])
  assert.equal(catalogQuery('сериал Гарри Поттер 2026'),'Гарри Поттер 2026')
  assert.equal(catalogQuery('фильм где потерялся кот'),'фильм где потерялся кот')
})
test('mistyped keyboard layout and legitimate English',()=>{
  assert.equal(searchMovies([other,film],'ufhhb gjnnth')[0],film)
  assert.equal(catalogQuery('ufhhb gjnnth'),'гарри поттер')
  for(const name of ['Nightshift','Ghostbusters','https://example.org/123'])assert.equal(catalogQuery(name),name)
})
test('a year can be a title',()=>{
  const movie={id:4,type:'film',title:'1917',year:2019}
  assert.equal(searchMovies([film,movie],'1917')[0],movie)
})
