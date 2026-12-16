import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const token = process.env.NOVA_VIBIX_TOKEN;
const batch = process.argv[2] === '--batch';
const local = process.argv.includes('--local');
if (!token && !local) throw new Error('NOVA_VIBIX_TOKEN is required');

const fields = ['id', 'type', 'name', 'name_rus', 'name_original', 'name_eng', 'year', 'kp_id', 'imdb_id',
  'kp_rating', 'imdb_rating', 'poster_url', 'backdrop_url', 'genre', 'country', 'description_short', 'duration'];
const pageSize = 100;
const output = batch ? process.argv[3] : local ? 'public/vibix-catalog' : process.argv[2] || 'docs/vibix-catalog';
const checkpoint = batch ? null : process.argv[3] || null;

// Reject an entire page before it can reach either a checkpoint or a public file.
function safeEntries(items) {
  return items.map(item => {
    const entry = {};
    for (const key of fields) {
      const value = item[key];
      if (value == null) continue;
      if (typeof value !== 'string' && typeof value !== 'number' &&
          !(['genre', 'country'].includes(key) && Array.isArray(value) && value.every(v => typeof v === 'string'))) {
        throw new Error('Unexpected metadata field type');
      }
      const text = JSON.stringify(value);
      if ((token && (text.includes(token) || text.includes(encodeURIComponent(token)))) ||
          /\bBearer\s+\S+|\d{2,12}(?:\||%7c)[a-z0-9_-]{32,}/i.test(text)) {
        throw new Error('Refusing to export sensitive metadata');
      }
      if (key === 'poster_url' || key === 'backdrop_url') {
        if (!URL.canParse(value)) continue;
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) continue;
      }
      entry[key] = value;
    }
    if (typeof entry.description_short === 'string') entry.description_short = entry.description_short.slice(0, 360);
    return entry;
  });
}

async function loadPage(type, page) {
  const saved = checkpoint && join(checkpoint, `${type}-${page}.json`);
  if (saved) {
    const data = await readFile(saved, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (data) return JSON.parse(data);
  }
  if (local) return null;
  const url = new URL('https://vibix.org/api/v1/publisher/videos/links');
  url.search = new URLSearchParams({ type, page, limit: pageSize, is_uploaded: '1', fields: fields.join(',') });
  for (let attempt = 0; attempt < 7; attempt++) {
    let response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(18000), redirect: 'error', headers: {
        Authorization: `Bearer ${token}`, Accept: 'application/json',
      } });
    } catch (error) {
      if (attempt === 6) throw error;
    }
    if (response?.ok) {
      const { data, meta } = await response.json();
      const last = Number(meta?.last_page);
      if (!Array.isArray(data) || !Number.isSafeInteger(last) || last < 1) throw new Error(`Unexpected catalog data for ${type} page ${page}`);
      const entries = safeEntries(data.filter(item => Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0));
      const result = { entries, last, total: Number(meta.total) };
      if (saved) await writeFile(saved, JSON.stringify(result));
      await delay(800);
      return result;
    }
    const status = response?.status;
    const retry = response?.headers.get('retry-after');
    const retryAfter = Number.isFinite(Number(retry)) ? Number(retry) : (Date.parse(retry) - Date.now()) / 1000;
    if (response) await response.body?.cancel();
    if (attempt === 6 || (status && status !== 429 && status < 500)) throw new Error(`Vibix request failed (${status || 'network'}) for ${type} page ${page}`);
    const wait = Math.max((status === 429 ? 15000 : 1000) * 2 ** attempt, Number.isFinite(retryAfter) ? retryAfter * 1000 : 0);
    console.log(`${type} page ${page}: ${status || 'network'}, retrying in ${Math.round(wait / 1000)}s`);
    if (batch && (status === 429 || wait > 30000)) return { retryAt: Date.now() + Math.ceil(wait) };
    await delay(wait);
  }
}

async function collect(type) {
  const first = await loadPage(type, 1);
  if (!first) return [];
  const pages = [first.entries];
  for (let page = 2; page <= first.last; page++) {
    const result = await loadPage(type, page);
    if (!result) break;
    pages[page - 1] = result.entries;
    if (page % 25 === 0) console.log(`${type}: ${page}/${first.last}`);
  }
  const entries = [...new Map(pages.flat().map(item => [Number(item.id), item])).values()];
  if (!local && (!entries.length || entries.length < first.total)) {
    throw new Error(`Incomplete ${type} catalog: ${entries.length} of ${first.total}`);
  }
  console.log(`${type}: ${entries.length} entries`);
  return safeEntries(entries);
}

async function refreshBatch() {
  const read = async (file, fallback) => {
    try { return JSON.parse(await readFile(join(output, file), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
  };
  const state = await read('progress.json', { next: 'serial' });
  if (state.retryAt > Date.now()) return;
  delete state.retryAt;
  const feeds = { movie: 'films.json', serial: 'series.json' };
  const rows = {};
  for (const [type, file] of Object.entries(feeds)) {
    rows[type] = new Map((await read(file, [])).map(item => [Number(item.id), item]));
    state[type] ??= { page: 1, seen: [] };
  }
  for (let count = 0; count < 26; count++) {
    const type = state.next;
    const cursor = state[type];
    const other = type === 'serial' ? 'movie' : 'serial';
    if (cursor.nextRun > Date.now()) {
      if (state[other].nextRun > Date.now()) break;
      state.next = other;
      continue;
    }
    const result = await loadPage(type, cursor.page);
    if (result.retryAt) { state.retryAt = result.retryAt; break; }
    if (!result.entries.length || !Number.isSafeInteger(result.total) || result.total < 1 ||
        result.entries.some(row => row.type !== type)) throw new Error('Invalid catalog page');
    for (const item of result.entries) {
      rows[type].set(Number(item.id), item);
      cursor.seen.push(Number(item.id));
    }
    cursor.total = result.total;
    console.log(type, cursor.page, '/', result.last, 'unique', rows[type].size);
    if (cursor.page >= result.last) {
      const current = new Set(cursor.seen);
      // A moving catalog can shift records between pages. Never truncate a good snapshot on a short read.
      if (current.size >= result.total && current.size >= rows[type].size * 0.9) {
        rows[type] = new Map([...current].map(id => [id, rows[type].get(id)]));
      }
      state[type] = { page: 1, total: result.total, seen: [], nextRun: Date.now() + 24 * 3600000 };
    } else cursor.page++;
    state.next = other;
  }
  for (const [type, file] of Object.entries(feeds)) {
    if (rows[type].size) await writeFile(join(output, file), JSON.stringify(safeEntries([...rows[type].values()])) + '\n');
  }
  await writeFile(join(output, 'progress.json'), JSON.stringify(state) + '\n');
}

if (batch) {
  await refreshBatch();
} else {
if (local && !checkpoint) throw new Error('Provide checkpoint directory after --local');
if (checkpoint) await mkdir(checkpoint, { recursive: true });
const films = await collect('movie');
const series = await collect('serial');
await mkdir(output, { recursive: true });
await Promise.all([
  films.length && writeFile(join(output, 'films.json'), JSON.stringify(films) + '\n'),
  series.length && writeFile(join(output, 'series.json'), JSON.stringify(series) + '\n'),
]);
}
