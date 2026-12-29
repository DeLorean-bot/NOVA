const { movieId, webUrl, mergePosterArtwork } = require('./core.cjs');

const kinds = /^(favorite|history|position|score|opinion):([1-9]\d{0,11})$/;
const MAX_RECORDS = 10000;
const MAX_POSITION = 200000;
const safeTime = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const formatDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '';
const brief = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
const safeUrl = value => { try { return value ? webUrl(value) : ''; } catch { return ''; } };
function episodeCoordinates(value) {
  const { season, episode } = value || {};
  if ([season, episode].every(number => Number.isSafeInteger(number) && number > 0 && number <= 10000)) return { season, episode };
}
function collapsEpisodeUrl(url, episode, time) {
  try {
    const link = new URL(url);
    if (link.username || link.password || !['https://api.nextembed.ws', 'https://api.embf.net'].includes(link.origin) ||
        !/^\/embed\/(?:movie|kp|imdb)\/[^/]+\/?$/.test(link.pathname) || !episodeCoordinates(episode)) return;
    link.searchParams.set('season', episode.season);
    link.searchParams.set('episode', episode.episode);
    link.searchParams.delete('time');
    if (Number.isFinite(time) && time > 5 && time <= MAX_POSITION) link.searchParams.set('time', Math.floor(time));
    return link.href;
  } catch {}
}

function movie(value) {
  const id = movieId(value?.id);
  return {
    id, title: brief(value.title, 250) || String(id), original: brief(value.original, 250),
    type: value.type === 'series' ? 'series' : 'film', year: Number(value.year) || null,
    rating: Number(value.rating) > 0 && Number(value.rating) <= 10 ? Number(value.rating) : null,
    ...mergePosterArtwork(value), cover: safeUrl(value.cover),
    ...(Number.isSafeInteger(value.vibixId) && value.vibixId > 0 && value.vibixId < 100_000_000_000 ? { vibixId: value.vibixId } : {}),
    ...(/^tt\d{7,10}$/.test(value.imdbId) ? { imdbId: value.imdbId } : {}),
    ...(value.country && {country:brief(value.country,250)}),
    genres: Array.isArray(value.genres) ? value.genres.slice(0, 5).map(g => brief(g, 80)).filter(Boolean) : [],
  };
}

function normalize(key, value) {
  if (value === null) return null;
  const [, kind, id] = key.match(kinds) || [];
  if (key === 'genres') return {
    genres: Array.isArray(value?.genres) ? value.genres.slice(0, 40).map(g => brief(g, 50)).filter(Boolean) : [],
    blockedGenres: Array.isArray(value?.blockedGenres) ? value.blockedGenres.slice(0, 40).map(g => brief(g, 50)).filter(Boolean) : [],
  };
  if (kind === 'position') {
    const time = value?.time;
    if (!Number.isFinite(time) || time < 0 || time > MAX_POSITION) throw new Error('Invalid playback position');
    const episode = episodeCoordinates(value.episode);
    return episode ? { time: Math.floor(time), episode } : { time: Math.floor(time) };
  }
  const result = movie(value?.movie);
  if (String(result.id) !== id) throw new Error('Mismatched movie');
  switch (kind) {
    case 'favorite': return { movie: result };
    case 'history': return {
      movie: result, openedAt: formatDate(value.openedAt), lastWatchedAt: formatDate(value.lastWatchedAt),
      watchedSeconds: Number.isFinite(value.watchedSeconds) ? Math.min(1e8, Math.max(0, value.watchedSeconds)) : 0,
      ...(value.episodeWatch && { episodeWatch:Object.fromEntries(Object.entries(value.episodeWatch)
        .filter(([key,n])=>/^\d{1,5}:\d{1,5}$/.test(key)&&Number.isFinite(n)&&n>0&&n<=200000).slice(-100)) }),
      ...(Number.isFinite(value.watchedDuration)&&value.watchedDuration>600&&value.watchedDuration<200000 && {watchedDuration:value.watchedDuration}),
      completed: value.completed === true,
    };
    case 'score':
      if (Number.isInteger(value.value) && value.value >= 1 && value.value <= 10) return { movie: result, value: value.value };
      break;
    case 'opinion':
      if (['liked', 'disliked', 'hidden'].includes(value.kind)) return { movie: result, kind: value.kind };
  }
  throw new Error('Invalid library record');
}

function project({ favorites = [], history = [], scores = {}, taste = {} }) {
  const values = {};
  const add = (key, value) => { try { values[key] = normalize(key, value); } catch {} };
  for (const item of favorites) add('favorite:' + item.id, { movie: item });
  for (const item of history) {
    add('history:' + item.id, { ...item, movie: item });
    if (item.type === 'film' || episodeCoordinates(item.resumeEpisode)) {
      if (Number.isFinite(item.resumePosition)) add('position:' + item.id, { time: item.resumePosition, episode: item.resumeEpisode });
    }
  }
  for (const score of Object.values(scores)) if (score?.movie) add('score:' + score.movie.id, score);
  for (const kind of ['liked', 'disliked', 'hidden']) for (const item of taste[kind] || []) add('opinion:' + item.id, { movie: item, kind });
  if (taste.genres?.length || taste.blockedGenres?.length) add('genres', taste);
  return values;
}

function observe(records, profile, writer, now = Date.now()) {
  const values = project(profile);
  const initialized = Object.keys(records).length !== 0;
  const stamp = Math.max(now, 1 + Object.values(records).reduce((latest, item) => Math.max(latest, item.at), 0));
  const result = { ...records };
  for (const key of new Set([...Object.keys(records), ...Object.keys(values)])) {
    const value = values[key] ?? null;
    const old = records[key];
    if (old && JSON.stringify(old.value) === JSON.stringify(value)) continue;
    // Imported collections have no saved modification time. A later intentional edit wins.
    const viewedAt = safeTime(Date.parse(value?.lastWatchedAt || value?.openedAt));
    result[key] = { at: initialized ? stamp : viewedAt, writer, value };
  }
  return result;
}

function merge(local, remote, now = Date.now()) {
  if (!remote || typeof remote !== 'object' || Array.isArray(remote) || Object.keys(remote).length > MAX_RECORDS) throw new Error('Invalid sync records');
  const result = { ...local };
  for (const [key, incoming] of Object.entries(remote)) {
    if ((!kinds.test(key) && key !== 'genres') || !incoming ||
        !/^[a-zA-Z0-9_-]{16,48}$/.test(incoming.writer) || !Number.isSafeInteger(incoming.at) ||
        incoming.at < 0 || incoming.at > now + 86400000) throw new Error('Invalid sync entry');
    const old = local[key];
    if (!old || incoming.at > old.at || incoming.at === old.at && incoming.writer > old.writer) {
      result[key] = { at: incoming.at, writer: incoming.writer, value: normalize(key, incoming.value) };
    }
  }
  if (Object.keys(result).length > MAX_RECORDS) throw new Error('Library sync limit reached');
  return result;
}

function apply(records, profile) {
  const originals = new Map([...profile.history, ...profile.favorites].map(item => [item.id, item]));
  const localHistory = new Map(profile.history.map(item => [item.id, item]));
  const favorites = [], history = [], scores = {};
  const taste = { ...profile.taste, liked: [], disliked: [], hidden: [], genres: [], blockedGenres: [] };
  const ordered = Object.entries(records).sort((a, b) => b[1].at - a[1].at || a[0].localeCompare(b[0]));
  for (const [key, { value }] of ordered) {
    if (!value) continue;
    const [kind, id] = key.split(':');
    const item = { age: '', description: '', ...originals.get(Number(id)), ...value.movie };
    if (kind === 'favorite') favorites.push(item);
    if (kind === 'history') {
      const { movie: summary, ...progress } = value;
      const position = records['position:' + id]?.value;
      history.push({ age: '', description: '', ...localHistory.get(Number(id)), ...summary, ...progress,
        resumePosition: summary.type === 'film' || position?.episode ? position?.time : undefined,
        resumeEpisode: summary.type === 'series' ? position?.episode : undefined });
    }
    if (kind === 'score') scores[id] = { movie: item, value: value.value };
    if (kind === 'opinion') taste[value.kind].push(item);
    if (kind === 'genres') { taste.genres = value.genres; taste.blockedGenres = value.blockedGenres; }
  }
  return { favorites, history, scores, taste };
}

module.exports = { observe, merge, apply, episodeCoordinates, collapsEpisodeUrl };
