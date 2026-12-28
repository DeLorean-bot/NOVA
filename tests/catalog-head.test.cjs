const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const mod = {}
require('node:vm').runInNewContext(ts.transpile(require('node:fs').readFileSync('src/appendCatalogPage.ts','utf8'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
}), {exports:mod})

test('refresh keeps the loaded tail, updates the head and survives a missing feed', () => {
  const previous = [{id:1},{id:2,poster:'poster',rating:5},{id:3}]
  assert.equal(mod.refreshCatalogHead(previous, []), previous)
  const current = mod.refreshCatalogHead(previous, [{id:4},{id:2,rating:8}])
  assert.deepEqual(Array.from(current, m=>m.id), [4,2,1,3])
  assert.equal(current[1].poster, 'poster')
  assert.equal(current[1].rating, 8)
})
