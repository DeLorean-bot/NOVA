const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createVibixSnapshot } = require('../electron/vibix-snapshot.cjs');

test('offline first page, stable pagination and fresh searches after background refresh', { timeout: 3000 }, async () => {
  let complete;
  const remote = new Promise(resolve => { complete = resolve; });
  const rows = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, kp_id: i + 1, name: 'Old ' + i }));
  const snapshot = createVibixSnapshot(() => remote, async () => rows);
  const page = number => snapshot({ type: 'films', page: number }, new Set([1]));
  const first = await page(1);
  assert.equal(first.items.length, 20);
  assert.equal(first.items[0].id, 2);
  assert.equal(first.nextPage, 2);
  complete(Response.json([{ id: 501, name: 'Fresh' }, ...rows]));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual((await page(2)).items.map(item => item.id), [22, 23]);
  assert.equal((await page(1)).items[0].id, 501);
  const searches = await Promise.all(['fresh', 'old'].map(name => snapshot({ name, page: 1 }, new Set([1]))));
  assert.equal(searches[0].items[0].id, 501);
  assert.equal(searches[1].items[0].id, 2);
});

test('missing bundle still uses remote catalog, with exclusions applied before paging', async () => {
  const snapshot = createVibixSnapshot(async () => Response.json([{id: 42, kp_id: 35}, {id: 19}]), async () => []);
  const result = await snapshot({type: 'series', page: 1}, new Set([35]));
  assert.deepEqual(result.items, [{id: 19}]);
  assert.equal(result.nextPage, null);
});

