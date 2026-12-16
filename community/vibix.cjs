const PAGE_SIZE = 20;
const FIELDS = ['id', 'type', 'name', 'name_rus', 'name_original', 'name_eng', 'year', 'kp_id', 'imdb_id',
  'kp_rating', 'imdb_rating', 'poster_url', 'backdrop_url', 'genre', 'country', 'description', 'description_short', 'duration'];

function createVibixCatalog(token, request = fetch) {
  return async function catalog(params) {
    if (!token) return { status: 503, body: { error: 'vibix_unconfigured' } };
    const type = params.get('type');
    const name = params.get('name')?.trim();
    const page = Number(params.get('page') ?? '1');
    const year = params.get('year');
    const minYear = params.get('minYear');
    const validYear = value => value === null || (/^\d{4}$/.test(value) && Number(value) >= 1888 && Number(value) <= new Date().getFullYear());
    if ((!name && !['films', 'series'].includes(type)) || (name && (name.length < 2 || name.length > 250)) ||
        !Number.isSafeInteger(page) || page < 1 || !validYear(year) || !validYear(minYear) || (year && minYear)) {
      return { status: 400, body: { error: 'invalid_catalog_request' } };
    }
    const url = new URL(name ? 'https://vibix.org/api/v1/publisher/videos/search' : 'https://vibix.org/api/v1/publisher/videos/links');
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', String(PAGE_SIZE));
    if (name) url.searchParams.set('name', name);
    else {
      url.searchParams.set('type', type === 'series' ? 'serial' : 'movie');
      url.searchParams.set('is_uploaded', '1');
      url.searchParams.set('fields', FIELDS.join(','));
      if (year) url.searchParams.append('year[]', year);
      if (minYear) for (let value = Number(minYear); value <= new Date().getFullYear(); value++) url.searchParams.append('year[]', String(value));
    }
    try {
      const result = await request(url, {
        method: name ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(7000),
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      if (name && result.status === 404) return { status: 200, body: { items: [], nextPage: null } };
      if (!result.ok) throw new Error('Vibix request failed');
      const body = await result.json();
      const items = Array.isArray(body) ? body : body.data;
      if (!Array.isArray(items)) throw new Error('Unexpected Vibix catalog response');
      const lastPage = Number(body.meta?.last_page);
      const next = Number.isSafeInteger(lastPage) ? page < lastPage : body.links ? Boolean(body.links.next) : items.length === PAGE_SIZE;
      return { status: 200, body: {
        items: items.filter(item => item && typeof item === 'object').map(item => Object.fromEntries(FIELDS.map(key => [key, item[key]]))),
        nextPage: next ? page + 1 : null,
      } };
    } catch { return { status: 502, body: { error: 'vibix_unavailable' } }; }
  };
}

module.exports = { createVibixCatalog };
