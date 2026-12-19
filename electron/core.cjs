const SOURCE = 'https://brogiro.top';
const API = 'https://playcdnfb.top';
const CONTENT_DOMAINS = new Set(['kinopoisk.ru', 'brogiro.top', 'brogiro.cfd', 'kinokino.vip']);

function webUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) throw new Error('Некорректный адрес');
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Нужна ссылка http:// или https://');
  }
  return url.href;
}

function contentInfo(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, '');
    if (!['https:', 'http:'].includes(url.protocol) || !CONTENT_DOMAINS.has(host)) return null;
    const match = url.pathname.match(/^\/(film|series)\/([1-9]\d{0,11})(?:\/|$)/);
    return match ? { type: match[1], id: Number(match[2]) } : null;
  } catch { return null; }
}

function movieId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 999999999999) throw new Error('Некорректный ID фильма');
  return id;
}

function imageUrl(value) {
  try { return value ? webUrl(value.replace(/^http:/, 'https:')) : ''; } catch { return ''; }
}
function thumbnailUrl(value) {
  const safe = imageUrl(value);
  try {
    const url = new URL(safe);
    if (url.hostname.endsWith('.yandex.net') && /^\/get-(ott|kinopoisk-image)\//.test(url.pathname)) url.pathname = url.pathname.replace(/\/orig$/, '/300x450');
    return url.href;
  } catch { return safe; }
}

function contentWarnings(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(item => typeof item === 'string' ? item : item?.name || item?.text)
    .filter(item => typeof item === 'string').map(item => item.trim().slice(0, 160)).filter(Boolean))].slice(0, 3);
}

function normalizeMovie(item) {
  const countries = item.countries ?? item.country;
  return {
    id: movieId(item.id),
    type: /series|serial|show/i.test(item.type || '') ? 'series' : 'film',
    title: String(item.title?.russian || item.title?.original || `Фильм ${item.id}`).slice(0, 250),
    original: String(item.title?.original || '').slice(0, 250),
    year: Number(item.year) || null,
    poster: thumbnailUrl(item.gallery?.posterUrl),
    cover: imageUrl(item.gallery?.coverUrl),
    rating: Number(item.rating?.kinopoisk?.value) || null,
    age: String(item.restriction?.age || '').replace(/\D/g, ''),
    contentWarnings: contentWarnings(item.restriction?.warnings),
    genres: (Array.isArray(item.genres) ? item.genres : []).map(g => String(g.name || '')).filter(Boolean).slice(0, 5),
    description: String(item.description || item.synopsis || '').slice(0, 4000),
    country: (Array.isArray(countries) ? countries.map(country => typeof country === 'string' ? country : country?.name || country?.title || country?.code || '').filter(Boolean).join(', ') : typeof countries === 'string' ? countries : '').slice(0, 250),
  };
}

function parseBlacklist(script) {
  const match = script.match(/BLACKLIST_IDS\s*=\s*\[([\d,\s]*)\]/);
  if (!match) throw new Error('Не удалось прочитать ограничения источника');
  return new Set(match[1].split(',').map(x => Number(x.trim())).filter(n => n > 0));
}

function normalizePlayers(data) {
  return (Array.isArray(data) ? data : []).flatMap((p, index) => {
    try {
      const url = webUrl(p.iframeUrl);
      const translations = (Array.isArray(p.translations) ? p.translations : []).flatMap(t => {
        try { return [{ name: String(t.name || 'По умолчанию').slice(0, 150), quality: String(t.quality || '').slice(0, 40), url: webUrl(t.iframeUrl) }]; } catch { return []; }
      });
      // A voice selector is meaningful only when the source gives that voice
      // its own URL. Shared URLs leave audio selection inside the provider.
      const uniqueTranslations = [...new Map(translations.filter(t => t.url !== url).map(t => [t.url, t])).values()];
      return [{ key: String(index), name: String(p.type || `Плеер ${index + 1}`).slice(0, 100), url, translations: uniqueTranslations }];
    } catch { return []; }
  });
}

const VIBIX_ID_BASE = 900_000_000_000;

function vibixMovie(item) {
  const providerId = Number(item?.id);
  if (!Number.isSafeInteger(providerId) || providerId < 1 || providerId >= 100_000_000_000) throw new Error('Invalid Vibix ID');
  const kp = Number(item.kp_id);
  const id = Number.isSafeInteger(kp) && kp > 0 && kp < VIBIX_ID_BASE ? kp : VIBIX_ID_BASE + providerId;
  const strings = values => (Array.isArray(values) ? values : []).filter(value => typeof value === 'string').slice(0, 12);
  const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const rating = value => Number(value) > 0 && Number(value) <= 10 ? Number(value) : null;
  return {
    id, vibixId: providerId, type: ['series', 'serial'].includes(item.type) ? 'series' : 'film',
    title: text(item.name_rus || item.name || item.name_original || item.name_eng, 250) || `Vibix ${providerId}`,
    original: text(item.name_original || item.name_eng, 250), year: Number(item.year) || null,
    poster: imageUrl(item.poster_url), cover: imageUrl(item.backdrop_url), age: '',
    rating: id < VIBIX_ID_BASE ? rating(item.kp_rating) : null, imdbRating: rating(item.imdb_rating),
    imdbId: /^tt\d{7,10}$/.test(item.imdb_id) ? item.imdb_id : '',
    genres: strings(item.genre), country: strings(item.country).join(', '),
    description: text(item.description || item.description_short, 4000), runtime: Number(item.duration) || null,
  };
}

function mergePosterArtwork(primary, extra) {
  const sources = [...new Set([primary?.poster, extra?.poster,
    ...(Array.isArray(primary?.posterAlternates) ? primary.posterAlternates.slice(0, 4) : []),
    ...(Array.isArray(extra?.posterAlternates) ? extra.posterAlternates.slice(0, 4) : []),
  ].map(imageUrl).filter(Boolean))].slice(0, 5);
  const [poster = '', ...alternates] = sources;
  return { poster, ...(alternates.length ? { posterAlternates: alternates } : {}) };
}

function mergeCatalogMovies(primary, extra) {
  const movies = new Map(primary.map(movie => [movie.id, movie]));
  const byImdb = new Map(primary.filter(movie => movie.imdbId).map(movie => [movie.type + ':' + movie.imdbId, movie.id]));
  for (const movie of extra) {
    const key = movie.type + ':' + movie.imdbId;
    const id = movie.id >= VIBIX_ID_BASE && movie.imdbId ? byImdb.get(key) ?? movie.id : movie.id;
    const original = movies.get(id);
    if (!original) {
      movies.set(id, movie);
      continue;
    }
    const merged = { ...movie, ...original, ...mergePosterArtwork(original, movie), vibixId: movie.vibixId ?? original.vibixId };
    for (const field of ['cover', 'description', 'original', 'imdbId', 'country', 'year', 'runtime', 'rating', 'imdbRating']) {
      if (!original[field] && movie[field]) merged[field] = movie[field];
    }
    if (!original.genres?.length && movie.genres?.length) merged.genres = movie.genres;
    movies.set(id, merged);
  }
  return [...movies.values()];
}

function vibixSource(id, imdbId, vibixId, type) {
  const url = new URL('https://delorean-bot.github.io/NOVA/vibix.html');
  // The publisher's /links row id is not necessarily the SDK's movie or series id.
  if (Number.isSafeInteger(id) && id > 0 && id < VIBIX_ID_BASE) {
    url.searchParams.set('kp', String(id));
  } else if (typeof imdbId === 'string' && /^tt\d{7,10}$/.test(imdbId)) {
    url.searchParams.set('imdb', imdbId);
  } else if (Number.isSafeInteger(vibixId) && vibixId > 0 && vibixId < 100_000_000_000) {
    url.searchParams.set(type === 'series' ? 'series' : 'movie', String(vibixId));
  } else if (Number.isSafeInteger(id) && id > VIBIX_ID_BASE && id < 1_000_000_000_000) {
    // Older synchronized entries stored only NOVA's synthetic id.
    url.searchParams.set(type === 'series' ? 'series' : 'movie', String(id - VIBIX_ID_BASE));
  } else {
    throw new Error('Invalid Vibix playback identifier');
  }
  url.hash = type === 'series' && /^tt\d{7,10}$/.test(imdbId) ? 'nova-' + imdbId : 'nova';
  return { name: 'Vibix', url: url.href, translations: [] };
}

module.exports = { SOURCE, API, VIBIX_ID_BASE, webUrl, contentInfo, movieId, normalizeMovie, parseBlacklist, normalizePlayers, contentWarnings, mergePosterArtwork, mergeCatalogMovies, vibixMovie, vibixSource };
