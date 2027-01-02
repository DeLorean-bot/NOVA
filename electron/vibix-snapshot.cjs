const { VIBIX_ID_BASE, vibixMovie } = require('./core.cjs');
const ORIGIN = 'https://raw.githubusercontent.com/DeLorean-bot/NOVA/vibix-catalog/';
const PAGE_SIZE = 20;

function normalizedTitle(value) {
  return String(value || '').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function createVibixSnapshot(request = fetch, bundled) {
  const cache = new Map();

  async function index(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Invalid Vibix catalog');
    const entries = [];
    for (let i = 0; i < rows.length; i++) {
      // Yield between batches on both Electron's main thread and Android's WebView.
      if (i && i % 6000 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      const item = rows[i];
      if (!item || !Number.isSafeInteger(Number(item.id)) || Number(item.id) <= 0) continue;
      entries.push({ item, id: Number(item.kp_id) || VIBIX_ID_BASE + Number(item.id) });
    }
    const byId = new Map(), imdbOnly = new Map();
    for (const row of entries) {
      if (row.id < VIBIX_ID_BASE && (!byId.has(row.id) || !byId.get(row.id).item.poster_url)) byId.set(row.id, row);
      if (row.id >= VIBIX_ID_BASE && /^tt\d{7,10}$/.test(row.item.imdb_id)) {
        const previous = imdbOnly.get(row.item.imdb_id);
        if (!previous?.item.poster_url) imdbOnly.set(row.item.imdb_id, row);
      }
    }
    return { entries, byId, imdbOnly };
  }

  // Ordinary browsing and ID lookups do not need a full-text index.
  async function prepareTitles(entries) {
    for (let i = 0; i < entries.length; i++) {
      if (i && i % 1000 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      const { item } = entries[i];
      entries[i].titles = [...new Set([item.name, item.name_rus, item.name_eng, item.name_original]
        .map(normalizedTitle).filter(Boolean))];
    }
  }

  function load(type) {
    const stored = cache.get(type);
    if (stored && stored.expires > Date.now()) return stored.promise;
    const entry = { expires: Date.now() + 30 * 60_000 };
    cache.set(type, entry);
    const remote = (async () => {
      const response = await request(ORIGIN + type + '.json', { signal: AbortSignal.timeout(8000), redirect: 'error' });
      if (!response.ok) throw new Error('Vibix catalog unavailable');
      return index(await response.json());
    })();
    // Never hold the first page behind a slow network. Future queries use the refresh.
    const local = bundled && Promise.resolve().then(() => bundled(type)).then(index);
    entry.promise = (local ? Promise.any([local, remote]) : remote).catch(error => {
      entry.expires = Date.now() + 60_000;
      throw error;
    });
    remote.then(fresh => { entry.promise = Promise.resolve(fresh); }, () => {});
    return entry.promise;
  }

  // Keep the same ordering while paging through a feed during the background refresh.
  const feeds = new Map();
  async function pageFromSnapshot(params, blocked) {
    const term = normalizedTitle(params.name);
    const lookup = term || params.kp || params.imdb;
    const page = Number(params.page);
    if (!Number.isSafeInteger(page) || page < 1 || (!lookup && !['films', 'series'].includes(params.type))) return null;
    const key = JSON.stringify([term, params.type, params.year, params.minYear, params.order, params.minutes]);
    const now = Date.now();
    for (const [id, feed] of feeds) if (feed.expires <= now) feeds.delete(id);
    let batch = page > 1 && feeds.get(key);
    if (!batch) {
      batch = { expires: Date.now() + 30 * 60_000,
        data: Promise.allSettled((lookup ? ['films', 'series'] : [params.type]).map(load)) };
      if (!params.kp && !params.imdb) {
        feeds.set(key, batch);
        if (feeds.size > 24) feeds.delete(feeds.keys().next().value);
      }
    }
    const results = await batch.data;
    const views = results.filter(result => result.status === 'fulfilled').map(result => result.value);
    if (!views.length) return null;
    if (term) await Promise.all(views.map(view => view.searchReady ??= prepareTitles(view.entries)));
    const matches = [];
    const ordered = term || params.order === 'year';
    outer: for (const list of views) {
      for (const row of list.entries) {
        const { item, titles } = row;
        if (params.minutes && !(Number(item.duration)>0 && Number(item.duration)<=Number(params.minutes))) continue;
        if (params.kp && row.id !== Number(params.kp)) continue;
        if (params.imdb && item.imdb_id !== params.imdb) continue;
        if (blocked.has(row.id) || (params.year && Number(item.year) !== Number(params.year)) ||
            (params.minYear && !(Number(item.year) >= Number(params.minYear)))) continue;
        if (term && !titles.some(title => title.includes(term))) continue;
        matches.push(row);
        if (!ordered && matches.length > page * PAGE_SIZE) break outer;
      }
    }
    if (term) matches.sort((a, b) => Number(b.titles.includes(term)) - Number(a.titles.includes(term)));
    else if (params.order === 'year') matches.sort((a, b) => (Number(b.item.year) || 0) - (Number(a.item.year) || 0));
    const offset = (page - 1) * PAGE_SIZE;
    return { items: matches.slice(offset, offset + PAGE_SIZE).map(row => row.item), nextPage: offset + PAGE_SIZE < matches.length ? page + 1 : null };
  }

  pageFromSnapshot.match = async (movies, blocked) => {
    const matches = await Promise.all(['film', 'series'].map(async type => {
      const current = movies.filter(movie => movie.type === type && !blocked.has(movie.id));
      if (!current.length) return [];
      const index = await load(type === 'film' ? 'films' : 'series').catch(() => null);
      if (!index) return [];
      return current.flatMap(movie => {
        const match = index.byId.get(movie.id) ?? index.imdbOnly.get(movie.imdbId);
        if (!match || blocked.has(match.id) ||
            (movie.imdbId && /^tt\d{7,10}$/.test(match.item.imdb_id) && movie.imdbId !== match.item.imdb_id)) return [];
        try {
          const linked = vibixMovie(match.item);
          return linked.type === type ? [linked] : [];
        } catch { return []; }
      });
    }));
    return matches.flat();
  };
  return pageFromSnapshot;
}

module.exports = { createVibixSnapshot };
