const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createVibixCatalog } = require('../community/vibix.cjs');
const { VIBIX_ID_BASE, vibixMovie, vibixSource } = require('../electron/core.cjs');

test('Vibix catalog forwards pagination and gives callers only title metadata', async () => {
  const catalog = createVibixCatalog('fixture-key', async (url, options) => {
    assert.equal(url.origin, 'https://vibix.org');
    assert.equal(url.searchParams.get('type'), 'serial');
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('year[]'), '2020');
    assert.equal(options.headers.Authorization, 'Bearer fixture-key');
    return Response.json({ data: [{ id: 9377, type: 'serial', embed_code: 'internal' }], meta: { last_page: 4 } });
  });
  const result = await catalog(new URLSearchParams({ type: 'series', page: '2', year: '2020' }));
  assert.equal(result.status, 200);
  assert.equal(result.body.nextPage, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(result.body.items)), [{ id: 9377, type: 'serial' }]);
});

test('Vibix entries without a Kinopoisk ID open by their original catalog ID', () => {
  const movie = vibixMovie({ id: 9377, type: 'serial', name: 'Example', kp_id: null });
  assert.equal(movie.id, VIBIX_ID_BASE + 9377);
  const url = new URL(vibixSource(movie.id, movie.imdbId, movie.vibixId, movie.type).url);
  assert.equal(url.searchParams.get('series'), '9377');
  assert.equal(url.searchParams.has('kp'), false);
  assert.equal(vibixMovie({ id: 9377, kp_id: 326, type: 'movie' }).id, 326);
});

const { createVibixSnapshot } = require('../electron/vibix-snapshot.cjs');
const { mergeCatalogMovies } = require('../electron/core.cjs');

test('Joining by KP and IMDb keeps the original playback identity, history and available metadata', () => {
  const primary = { id: 326, type: 'film', title: 'Original', imdbId: 'tt0111161', resumePosition: 124, cover: '' };
  for (const kp_id of [326, null]) {
    const extra = vibixMovie({ id: 25, kp_id, imdb_id: primary.imdbId, backdrop_url: 'https://example.org/a.jpg' });
    const merged = mergeCatalogMovies([primary], [extra]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].resumePosition, 124);
    assert.equal(merged[0].id, 326);
    assert.equal(merged[0].title, 'Original');
    assert.equal(merged[0].vibixId, 25);
    assert.equal(merged[0].cover, extra.cover);
  }
  assert.equal(mergeCatalogMovies([primary], [vibixMovie({ id: 26, type: 'serial', imdb_id: primary.imdbId })]).length, 2);
});

test('Local catalog works with missing series, honors exclusions, and paginates after filtering', async () => {
  let calls = 0;
  const rows = Array.from({ length: 22 }, (_, i) => ({ id: i+1, kp_id: i || null, name: 'Ёлки ' + i, year: 2000+i }));
  rows[0].imdb_id = 'tt0111161';
  const page = createVibixSnapshot(async () => { calls++; return new Response(null, { status: 404 }); },
    async type => type === 'films' ? rows : []);
  const search = params => page({ page: 1, ...params }, new Set([1]));
  const first = await search({ name: 'елки' });
  assert.equal(first.items.length, 20);
  assert.equal(first.nextPage, 2);
  assert.ok(!first.items.some(row => row.kp_id === 1));
  assert.deepEqual((await search({ name: 'ёлки', page: 2 })).items, [rows[21]]);
  assert.deepEqual((await search({ kp: VIBIX_ID_BASE + 1 })).items, [rows[0]]);
  assert.deepEqual((await search({ imdb: 'tt0111161' })).items, [rows[0]]);
  assert.deepEqual((await search({ type: 'films', minYear: 2020, order: 'year' })).items, [rows[21], rows[20]]);
  assert.equal(await search({ type: 'series' }), null);
  assert.equal(calls, 2);
});

test('Catalog export fails closed for reflected secrets, including cached pages', async t => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const cwd = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'nova-export-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const token = 'fixture' + '|sensitive';
  const exportPage = async entry => {
    await fs.writeFile(path.join(cwd, 'movie-1.json'), JSON.stringify({ last: 1, total: 1, entries: [{ id: 1, ...entry }] }));
    return spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/export-vibix-catalog.mjs'), '--local', cwd],
      { cwd, encoding: 'utf8', env: { ...process.env, NOVA_VIBIX_TOKEN: token } });
  };
  const output = path.join(cwd, 'public/vibix-catalog/films.json');
  for (const name of [token, encodeURIComponent(token), { nested: token }, 'Bearer dummy']) {
    const result = await exportPage({ name });
    assert.notEqual(result.status, 0);
    assert.ok(!result.stderr.includes(token));
    await assert.rejects(fs.access(output), { code: 'ENOENT' });
  }
  const result = await exportPage({ name: 'Film', iframe_url: token, poster_url: 'https://example.org/i?signature=hidden' });
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(await fs.readFile(output, 'utf8')), [{ id: 1, name: 'Film' }]);
});

test('WebView prefers verified external identifiers over publisher row numbers', () => {
  assert.equal(new URL(vibixSource(5928, 'tt0104431', 907059, 'film').url).search, '?kp=5928');
  assert.equal(new URL(vibixSource(6391711, 'tt28288478', 1065653, 'series').url).search, '?kp=6391711');
  assert.equal(new URL(vibixSource(VIBIX_ID_BASE + 907059, 'tt0104431', 907059, 'film').url).search, '?imdb=tt0104431');
});

test('A matching Vibix title outside the current page adds its artwork without replacing existing artwork', async () => {
  const unrelated = Array.from({ length: 22 }, (_, i) => ({ id: i + 1, kp_id: 100 + i, type: 'movie' }));
  const items = [...unrelated,
    { id: 9377, kp_id: 326, type: 'movie', poster_url: 'https://example.org/vibix.jpg' },
    { id: 1189, type: 'movie', imdb_id: 'tt0076759', poster_url: 'https://example.org/imdb.jpg' },
  ];
  const snapshot = createVibixSnapshot(async () => Response.json(items));
  const primary = [
    { id: 326, type: 'film', poster: 'https://example.org/legacy.jpg' },
    { id: 333, type: 'film', imdbId: 'tt0076759', poster: '' },
  ];
  const first = await snapshot({ type: 'films', page: '1' }, new Set());
  assert.equal(first.items.some(item => item.id === 9377), false);
  const links = await snapshot.match(primary, new Set());
  const films = mergeCatalogMovies(primary, links);
  assert.deepEqual(films.map(movie => [movie.id, movie.vibixId, movie.poster, movie.posterAlternates]), [
    [326, 9377, 'https://example.org/legacy.jpg', ['https://example.org/vibix.jpg']],
    [333, 1189, 'https://example.org/imdb.jpg', undefined],
  ]);
  assert.deepEqual(await snapshot.match([primary[0]], new Set([326])), []);
  assert.deepEqual(await snapshot.match([{ ...primary[0], type: 'series' }], new Set()), []);
});

test('Vibix entries synchronized by older versions can still play by their saved ID', () => {
  const url = new URL(vibixSource(VIBIX_ID_BASE + 9377, undefined, undefined, 'series').url);
  assert.equal(url.searchParams.get('series'), '9377');
});
