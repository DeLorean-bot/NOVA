const test = require('node:test');
const assert = require('node:assert/strict');
const { orderSources, preferredTrack, remember } = require('../electron/playback-choice.cjs');

const source = { name:'Cinema', url:'https://example.test/a', translations:[
  { name:'Dub', quality:'720p', url:'https://example.test/b' },
  { name:'Dub', quality:'1080p' },
  { name:'Original', quality:'4K' },
] };
const other = { name:'Series', translations:[] };

test('audio selection survives playlist reordering without storing URLs', () => {
  const [choice] = remember([], 23, source, 0);
  assert.equal(JSON.stringify(choice).includes('https:'), false);
  assert.equal(preferredTrack({ ...source, translations:source.translations.toReversed() }, choice), 2);
  assert.equal(preferredTrack(other, choice), -1);
  assert.equal(preferredTrack(source, { ...choice, quality:'480p' }), 1);
});

test('returning to automatic audio clears the preference only for this title', () => {
  const initial = remember(remember([], 23, source, 1), 42, source, 2);
  const updated = remember(initial, 23, source, -1);
  assert.equal(updated.length, 2);
  assert.equal(preferredTrack(source, updated[0]), -1);
  assert.equal(preferredTrack(source, updated[1]), 2);
});

test('episode compatibility takes priority, then title choice and quality', () => {
  const items = [other, source];
  const [choice] = remember([], 1, source, 1);
  assert.equal(orderSources(items, choice, other.name)[0], source);
  assert.equal(orderSources(items, choice, other.name, p => p === other)[0], other);
  assert.equal(orderSources(items)[0], source);
  assert.equal(items[0], other);
});
