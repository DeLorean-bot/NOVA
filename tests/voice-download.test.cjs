const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { install, modelFor } = require('../electron/voice-download.cjs');

test('Voice downloads are restricted to supported languages', () => {
  assert.notEqual(modelFor('ru-RU').sha, modelFor('en-US').sha);
  assert.throws(() => modelFor('../unknown'), /Unsupported/);
});

test('Voice cache is verified offline and invalid downloads leave existing files intact', async t => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'nova-model-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const model = { dir: 'en', name: 'example', files: ['model'], sha: 'invalid',
    checksums: [createHash('sha256').update('good').digest('hex')] };
  const file = path.join(root, 'en', 'model');
  await fs.mkdir(path.dirname(file));
  await fs.writeFile(file, 'good');
  await install(root, model, assert.fail, assert.fail);
  await fs.writeFile(file, 'old');
  await assert.rejects(install(root, model, () => {}, async () => new Response('bad')), /checksum/);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ['model']);
  assert.equal(await fs.readFile(file, 'utf8'), 'old');
});
