const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const { createPosterStatus } = require('../electron/posters.cjs')
const mod = {}
require('node:vm').runInNewContext(ts.transpile(fs.readFileSync('src/poster-sources.ts','utf8'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
}), {exports:mod})
const { posterSources, posterQueries, matchPoster } = mod
const movie = {id:900000000101, title:'Грань', original:'Fringe', year:2008, type:'series', poster:''}
const candidate = {...movie,id:123, poster:'https://example.org/poster.jpg'}

test('Vibix-only entries resolve by exact title, year and type without manufacturing a KP ID', () => {
  assert.equal(posterSources(movie).length,0)
  assert.deepEqual([...posterQueries(movie)],['name:Fringe','name:Грань'])
  assert.equal(matchPoster(movie,'name:Fringe',[candidate]),candidate)
  for(const other of [{type:'film'}, {year:2022}, {original:'Fringes'}])
    assert.equal(matchPoster(movie,'name:Fringe',[{...candidate,...other}]),undefined)
  assert.equal(matchPoster(movie,'name:Fringe',[candidate,{...candidate,id:456}]),undefined)
  assert.equal(matchPoster({...candidate,id:456},'name:Fringe',[candidate]),undefined)
})
test('Attempt both identifiers, retain extra posters and retry Yandex on a different host', () => {
  const title = {...candidate,imdbId:'tt1234567',poster:'https://test.svc.cdn.yandex.net/get-kinopoisk-image/1/abc/600x900',posterAlternates:[candidate.poster]}
  assert.deepEqual([...posterQueries(title)].slice(0,2),['tt1234567','123'])
  const sources = posterSources(title)
  assert.equal(sources[1],'https://avatars.mds.yandex.net/get-kinopoisk-image/1/abc/600x900')
  assert.equal(sources[2],candidate.poster)
  assert.ok(sources.includes('https://st.kp.yandex.net/images/film_big/123.jpg'))
})
test('Network miss is retried rather than cached for six hours', async () => {
  let n=0
  const check=createPosterStatus(async()=>++n===1 ? null : Buffer.from('ok'))
  assert.equal((await check(123)).missing,true)
  assert.equal((await check(123)).missing,false)
})
const artwork = { id:'tt5578062', l:'Once Upon a Time in Texas', y:2026, qid:'movie',
  i:{imageUrl:'https://m.media-amazon.com/images/M/MV5Babc@._V1_.jpg'} }
const texas = {...movie, title:'Однажды в Техасе', original:artwork.l, year:2026, type:'film'}
test('Independent artwork lookup checks year, type, ambiguity and exact IMDb identity', () => {
  assert.equal(mod.imdbQuery(texas),'once upon a time in texas')
  const result = mod.imdbArtwork(texas,{d:[artwork]})
  assert.equal(result.poster,'https://m.media-amazon.com/images/M/MV5Babc@._V1_UX480_.jpg')
  assert.equal(result.id,texas.id)
  assert.ok(result.posterAlternates[0].startsWith('https://images-na.ssl-images-amazon.com/'))
  for(const other of [{y:2020},{qid:'tvSeries'},{l:'Death in Texas'},{i:{imageUrl:'https://example.com/a.jpg'}}])
    assert.equal(mod.imdbArtwork(texas,{d:[{...artwork,...other}]}),undefined)
  assert.equal(mod.imdbArtwork(texas,{d:[artwork,{...artwork,id:'tt1111111'}]}),undefined)
  const french = {...texas,title:'Наше спасение',original:'Notre salut',imdbId:'tt41593304'}
  assert.equal(mod.imdbQuery(french),french.imdbId)
  assert.equal(mod.imdbArtwork(french,{d:[artwork]}),undefined)
  assert.ok(mod.imdbArtwork(french,{d:[{...artwork,id:french.imdbId,l:'A Man of His Time'}]}))
})

test('grid limits downloaded resolution and keeps originals as fallback', () => {
  const poster = 'https://image.tmdb.org/t/p/original/abc.jpg'
  const large = 'https://avatars.mds.yandex.net/get-kinopoisk-image/1/test/600x900'
  const row = {...movie,poster,posterAlternates:[large]}
  assert.deepEqual([...posterSources(row,230)], [poster.replace('original','w342'),poster,large.replace('600x900','300x450'),large])
  assert.equal(posterSources(row,455)[0],poster.replace('original','w500'))
  assert.equal(posterSources(row,620)[0],poster.replace('original','w780'))
  assert.equal(posterSources(row)[0],poster)
  assert.equal(posterSources({...row,poster:poster+'?signature=value'},230)[0],poster+'?signature=value')
})
