const { VIBIX_ID_BASE } = require('./core.cjs');
const ORIGIN = 'https://raw.githubusercontent.com/DeLorean-bot/NOVA/vibix-catalog/';
const PAGE_SIZE = 20;

function normalizedTitle(value) {
  return String(value || '').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function createVibixSnapshot(request = fetch, bundled) {
  const cache = new Map();

  function load(type) {
    const stored = cache.get(type);
    if (stored && stored.expires > Date.now()) return stored.promise;
    const promise = (async () => {
      function index(rows) {
        if (!Array.isArray(rows) || !rows.length) throw new Error('Invalid Vibix catalog');
        return rows.filter(item => item && Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0).map(item => ({
          item, id: Number(item.kp_id) || VIBIX_ID_BASE + Number(item.id),
          titles: [...new Set([item.name, item.name_rus, item.name_eng, item.name_original].map(normalizedTitle).filter(Boolean))],
        }));
      }
      try {
        const response = await request(ORIGIN + type + '.json', { signal: AbortSignal.timeout(8000), redirect: 'error' });
        if (!response.ok) throw new Error('Vibix catalog unavailable');
        return index(await response.json());
      } catch (error) {
        if (!bundled) throw error;
        return index(await bundled(type));
      }
    })().catch(error => {
      if (cache.get(type)?.promise === promise) cache.get(type).expires = Date.now() + 60_000;
      throw error;
    });
    cache.set(type, { promise, expires: Date.now() + 30 * 60_000 });
    return promise;
  }

  return async function pageFromSnapshot(params, blocked) {
    const term = normalizedTitle(params.name);
    const lookup = term || params.kp || params.imdb;
    const page = Number(params.page);
    if (!Number.isSafeInteger(page) || page < 1 || (!lookup && !['films', 'series'].includes(params.type))) return null;
    const results = await Promise.allSettled((lookup ? ['films', 'series'] : [params.type]).map(load));
    const views = results.filter(result => result.status === 'fulfilled').map(result => result.value);
    if (!views.length) return null;
    const matches = [];
    for (const list of views) {
      for (const row of list) {
        const { item, titles } = row;
        if (params.kp && row.id !== Number(params.kp)) continue;
        if (params.imdb && item.imdb_id !== params.imdb) continue;
        if (blocked.has(row.id) || (params.year && Number(item.year) !== Number(params.year)) ||
            (params.minYear && !(Number(item.year) >= Number(params.minYear)))) continue;
        if (term && !titles.some(title => title.includes(term))) continue;
        matches.push(row);
      }
    }
    if (term) matches.sort((a, b) => Number(b.titles.includes(term)) - Number(a.titles.includes(term)));
    else if (params.order === 'year') matches.sort((a, b) => (Number(b.item.year) || 0) - (Number(a.item.year) || 0));
    const offset = (page - 1) * PAGE_SIZE;
    return { items: matches.slice(offset, offset + PAGE_SIZE).map(row => row.item), nextPage: offset + PAGE_SIZE < matches.length ? page + 1 : null };
  };
}

module.exports = { createVibixSnapshot };
