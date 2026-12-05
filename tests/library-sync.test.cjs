const { test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { randomBytes } = require('node:crypto');
const { observe, merge, apply, collapsEpisodeUrl } = require('../electron/library-sync.cjs');
const { createLanSync, encrypt, decrypt, privateIPv4 } = require('../electron/lan-sync.cjs');

const pc = '0'.repeat(32);
const phone = '1'.repeat(32);
const film = id => ({ id, title: 'Film ' + id, type: 'film' });
const profile = (favorites = [], history = []) => ({ favorites, history, scores: {}, taste: {} });

test('independent edits travel both ways and a removed favorite stays removed', () => {
  const initial = observe({}, profile([film(1)]), pc, 1);
  const laptop = observe(initial, profile([], [{ ...film(1), resumePosition: 375 }]), pc, 20);
  const mobile = observe(initial, { ...profile([film(1), film(2)]), scores: { 1: { movie: film(1), value: 8 } } }, phone, 21);
  const result = merge(laptop, mobile, 22);
  assert.deepEqual(result, merge(mobile, laptop, 22));
  const library = apply(result, profile());
  assert.deepEqual(library.favorites.map(movie => movie.id), [2]);
  assert.equal(library.history[0].resumePosition, 375);
  assert.equal(library.scores[1].value, 8);
  assert.deepEqual(observe(result, library, phone, 23), result);
  assert.deepEqual(merge(result, initial, 23), result);
});

test('watching from a fresh device keeps the position reported by the other device', () => {
  const known = observe({}, profile([], [{ ...film(1), resumePosition: 400 }]), pc, 1);
  const opened = observe({}, profile([], [{ ...film(1), openedAt: '2025-01-01T00:00:00Z' }]), phone, 2);
  const library = apply(merge(opened, known), profile());
  assert.equal(library.history[0].resumePosition, 400);
  assert.throws(() => merge(known, { 'position:1': { writer: phone, at: 4, value: { time: 999999 } } }));
  assert.equal(privateIPv4('192.168.10.2'), true);
  assert.equal(privateIPv4('8.8.8.8'), false);
});

test('series progress travels in both directions as a single episode and position', () => {
  const series = { ...film(2), type: 'series' };
  const opened = profile([], [series]);
  const initial = observe({}, opened, pc, 1);
  const desktop = observe(initial, profile([], [{ ...series, resumeEpisode: { season: 2, episode: 3 }, resumePosition: 375 }]), pc, 10);
  const synced = apply(merge(initial, desktop), opened);
  assert.deepEqual(synced.history[0].resumeEpisode, { season: 2, episode: 3 });
  assert.equal(synced.history[0].resumePosition, 375);
  assert.deepEqual(observe(desktop, synced, phone, 11), desktop);
  const latest = observe(desktop, profile([], [{ ...synced.history[0], resumeEpisode: { season: 2, episode: 4 }, resumePosition: 12 }]), phone, 20);
  const backOnDesktop = apply(merge(desktop, latest), synced);
  assert.deepEqual(backOnDesktop.history[0].resumeEpisode, { season: 2, episode: 4 });
  assert.equal(backOnDesktop.history[0].resumePosition, 12);
  const deleted = observe(latest, profile(), pc, 21);
  assert.deepEqual(apply(merge(latest, deleted), synced).history, []);
  const legacy = { ...initial, 'position:2': { writer: pc, at: 6, value: { time: 375 } } };
  assert.equal(apply(legacy, opened).history[0].resumePosition, undefined);
});

test('episode URLs include a position only for a valid episode on a supported provider', () => {
  const episode = { season: 2, episode: 7 };
  assert.equal(collapsEpisodeUrl('https://api.nextembed.ws/embed/movie/17?voice=4', episode, 342.8),
    'https://api.nextembed.ws/embed/movie/17?voice=4&season=2&episode=7&time=342');
  assert.equal(collapsEpisodeUrl('https://api.nextembed.ws/embed/movie/17?time=45', episode, 0),
    'https://api.nextembed.ws/embed/movie/17?season=2&episode=7');
  assert.equal(collapsEpisodeUrl('https://unrelated.test/embed/movie/17', episode, 342), undefined);
  assert.equal(collapsEpisodeUrl('https://api.nextembed.ws/embed/movie/17', { season: 1, episode: 0 }, 342), undefined);
});

function request(port, packet) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(port, '127.0.0.1');
    const header = Buffer.alloc(4);
    header.writeUInt32BE(packet.length);
    const chunks = [];
    socket.setTimeout(3000, () => socket.destroy(new Error('Timed out')));
    socket.on('error', reject);
    socket.on('data', chunk => chunks.push(chunk));
    socket.on('end', () => resolve(Buffer.concat(chunks).subarray(4)));
    socket.once('connect', () => socket.write(Buffer.concat([header, packet])));
  });
}

test('LAN pairing encrypts both directions and rejects wrong keys and duplicate packets', async t => {
  const desktop = observe({}, profile([film(1)]), pc);
  const mobile = observe({}, profile([film(2)]), phone);
  let retained = desktop, calls = 0;
  const listener = createLanSync({
    testHost: '127.0.0.1', readConfig: async () => null, writeConfig: async () => {},
    exchange: async value => { calls++; retained = merge(retained, value); return retained; },
  });
  t.after(() => listener.stop());
  const { code, qr } = await listener.invite('127.0.0.1');
  assert.match(qr, /^data:image\/png;base64,/);
  const [, , port, secret] = code.split(':');
  const key = Buffer.from(secret, 'base64url');
  const payload = { at: Date.now(), records: mobile };
  const packet = encrypt(key, 'NOVA LAN v1 request', payload);
  const response = await request(Number(port), packet);
  const nonce = packet.subarray(0, 12).toString('hex');
  const verified = decrypt(key, 'NOVA LAN v1 reply ' + nonce, response);
  assert.equal(Object.keys(verified.records).length, 2);
  assert.equal((await request(Number(port), packet)).length, 0);
  assert.equal((await request(Number(port), encrypt(randomBytes(32), 'NOVA LAN v1 request', payload))).length, 0);
  assert.equal(calls, 1);
});
