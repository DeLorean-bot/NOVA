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
