const test = require('node:test');
const assert = require('node:assert/strict');
const { RecentCache } = require('../electron/recent-cache.cjs');

test('long catalog sessions retain recent reads and edits within a fixed budget', () => {
  const cache = new RecentCache(3);
  cache.set('active', 1).set('old', 2).set('edited', 3);
  for (let i = 0; i < 10000; i++) {
    assert.equal(cache.get('active'), 1);
    cache.set('edited', i);
    cache.set(i, i);
  }
  assert.equal(cache.size, 3);
  assert.equal(cache.get('old'), undefined);
  assert.equal(cache.get('edited'), 9999);
  assert.equal(cache.get(9999), 9999);
});
