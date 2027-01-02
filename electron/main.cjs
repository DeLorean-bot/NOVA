const {createNativeMenus}=require('./native-menu.cjs');
const { createAppearanceStore } = require('./appearance.cjs');
const { readProfile, patchProfile } = require('./profile.cjs');
const { normalViewBounds, shouldShowEmbeddedView, isPlayerDoubleClick } = require('./view-layout.cjs');
const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, Menu, Tray, webFrameMain, globalShortcut, Notification, screen, nativeImage, nativeTheme, net, safeStorage, clipboard } = require('electron');
const englishMessages = require('./locales/en.json');
const { resolveLanguage } = require('./language.cjs');
const { checkForUpdate, readReleaseNotes } = require('./releases-update.cjs');
const { createAppUpdates } = require('./app-updates.cjs');
const { createCommunity, discoverCommunity } = require('./community.cjs');
const { createGistCommunity, activationPage } = require('./gist-community.cjs');
const gistConfig = require('./gist-config.json');
const path = require('node:path');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const { randomBytes } = require('node:crypto');
const { createLanSync } = require('./lan-sync.cjs');
const librarySync = require('./library-sync.cjs');
const playbackChoice = require('./playback-choice.cjs');
const { pathToFileURL } = require('node:url');
const { SOURCE, API, VIBIX_ID_BASE, webUrl, contentInfo, movieId, normalizeMovie, mergePosterArtwork, parseBlacklist, normalizePlayers, contentWarnings, mergeCatalogMovies, vibixMovie, vibixSource } = require('./core.cjs');
const { createVibixSnapshot } = require('./vibix-snapshot.cjs');
const adblock = require('./adblock.cjs');
const { metadataEndpoint, metadataPage, catalogParams, filterCatalogPage, externalTitle } = require('./library-source.cjs');
const { plotWords, findPlotMovies } = require('./plot-search.cjs');
const { chromiumFetch } = require('./network.cjs');
const { sceneColors, seekIntro, videoFacts, restorePosition, playedDelta, watchProgress, reachedFinale, seriesEpisodeEnded } = require('./playback.cjs');
const { createPlaybackWarning } = require('./playback-warning.cjs');
const { castQuery, castCredits } = require('./cast-credits.cjs');
const { createUpcoming } = require('./upcoming.cjs');
const { releaseTransition, dismissReleaseNotices } = require('./releases.cjs');
const { createRatings } = require('./ratings.cjs');
const { bindPlayerFullscreenKey } = require('./player-fullscreen-key.cjs');
const { createRecommendationSource } = require('./recommendation-source.cjs');
const { cleanTaste, rateMovie, GENRES } = require('./taste.cjs');
const {trailerDestination}=require('./trailers.cjs');
const {createPosterStatus}=require('./posters.cjs');
const ratingsFor = createRatings(async url => {
  const response = await chromiumFetch(url, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json, text/html' } });
  if (!response.ok) throw new Error('Рейтинги временно недоступны');
  return response.text();
});

const discord = require('./discord-presence.cjs').createPresence();
const discordId = '1587215789457678478';
const testProfile = process.argv.find(a => a.startsWith('--test-profile='));
if (testProfile) app.commandLine.appendSwitch('mute-audio');
const previewWindow = Boolean(testProfile) && process.argv.includes('--preview-window');
// The public name changed. Keep the existing profile and Chromium sessions in place.
app.setPath('userData', testProfile
  ? path.resolve(testProfile.slice('--test-profile='.length))
  : path.join(app.getPath('appData'), 'Кадр'));
const localPage = path.join(__dirname, '..', 'dist', 'index.html');
const iconFile = (name = '') => path.join(__dirname, '..', 'build', `icon${name}.png`);
function windowIcon() {
  if (process.platform !== 'win32' || nativeTheme.shouldUseHighContrastColors) return iconFile();
  return iconFile(nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? '-dark' : '-light');
}
let nativeMenus, playbackWarning, warningProbeTimer, warningRevision = 0;
let win, dataFile, appearanceStore, writeQueue = Promise.resolve(), blacklist, blacklistTime = 0;
let state = { profile: readProfile(null, nativeImage.createFromDataURL), favorites: [], history: [], releases: [], sites: [], scores: {}, theme: 'light', motion: true, glassBackground: true, taste: cleanTaste({}, cleanMovie), sidebarCollapsed: false };
let language = 'ru';
let languageMode = 'system';
let languageWrite = Promise.resolve();
let finishUpdateLog, appUpdates, desktopUpdateNotice, community, gistCommunity, communityTimer, communityDiscovery;
let lanSync, syncRecords, syncWriter = randomBytes(16).toString('hex');
let playerSessionReady;
const uiText = (message, ...values) => {
  const template = language === 'en' && Object.hasOwn(englishMessages, message) ? englishMessages[message] : message;
  return template.replace(/\{(\d+)\}/g, (match, index) => Number(index) < values.length ? String(values[Number(index)]) : match);
};
let playbackTimer, releasesTimer, pollingPlayback = false, checkingReleases = false, lastProgressSave = 0;
const { RecentCache } = require('./recent-cache.cjs');
const { createPlayerLookup } = require('./playback-requests.cjs');
const tabs = new Map(), knownMovies = new RecentCache(1500), catalogCache = new Map();
let active = null, concealed = false, nextTab = 1, concealRevision = 0;
let previewRevision = 0;
let metadataBase = '', metadataAt = 0;
const searchCache = new Map(), metadataPending = new Map();
let endpointPending, blacklistPending;
const recommendationCandidates = createRecommendationSource({ catalog, browse: sourceBrowse, profile: () => state, blocked: restrictions });
let fullscreenExit = null, fullscreenRestore = null, fullscreenWanted = false;
let vibixOrigin, vibixOriginExpires = 0, vibixOriginPending;
const vibixSnapshot = createVibixSnapshot(fetch, async type => {
  const filename = path.join(__dirname, '..', 'dist', 'vibix-catalog', type + '.json');
  return JSON.parse(await fs.readFile(filename, 'utf8'));
});

function vibixResult(items, nextPage, exclusions, page) {
  const movies = items.flatMap(item => {
    try {
      const movie = vibixMovie(item);
      if (exclusions.has(movie.id)) return [];
      const known = knownMovies.get(movie.id);
      knownMovies.set(movie.id, { ...movie, ...known, ...mergePosterArtwork(known, movie), vibixId: movie.vibixId });
      return [movie];
    } catch { return []; }
  });
  return { movies, nextPage: Number.isSafeInteger(nextPage) && nextPage > Number(page) ? nextPage : null };
}

async function vibixPage(params, blocked) {
  try {
    const exclusions = blocked ?? await restrictions();
    const snapshot = await vibixSnapshot(params, exclusions).catch(() => null);
    if (!snapshot && (params.kp || params.imdb)) return null;
    if (snapshot) return vibixResult(snapshot.items, snapshot.nextPage, exclusions, params.page);
    if (Date.now() >= vibixOriginExpires) {
      vibixOriginPending ??= (async () => {
        const response = await fetch('https://delorean-bot.github.io/NOVA/vibix-catalog.json', { signal: AbortSignal.timeout(2500) });
        const value = response.ok ? (await response.json()).origin : null;
        const url = value ? new URL(value) : null;
        vibixOrigin = url?.protocol === 'https:' && !url.username && !url.password ? url.origin : null;
        vibixOriginExpires = Date.now() + 300_000;
      })().finally(() => { vibixOriginPending = undefined; });
      await vibixOriginPending;
    }
    if (!vibixOrigin) return null;
    const url = new URL('/v1/vibix/catalog', vibixOrigin);
    url.search = new URLSearchParams(params);
    const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!response.ok) return null;
    const { items, nextPage } = await response.json();
    return vibixResult(items, nextPage, exclusions, params.page);
  } catch { return null; }
}

async function combineCatalogs(primary, extra) {
  if (!extra && primary.status === 'rejected') throw primary.reason;
  const existing = primary.status === 'fulfilled' ? primary.value : { movies: [], nextPage: null };
  const linked = extra && existing.movies.length
    ? await restrictions().then(blocked => vibixSnapshot.match(existing.movies, blocked)).catch(() => [])
    : [];
  const movies = mergeCatalogMovies(mergeCatalogMovies(existing.movies, linked), extra?.movies ?? []);
  for (const movie of movies) if (movie.vibixId) knownMovies.set(movie.id, movie);
  return { movies, nextPage: existing.nextPage || extra?.nextPage };
}

// Resolve a single title without going through the current search or tab.
const pendingTitles = new Map();
function resolveTitle(id) {
  id = movieId(id);
  let pending = pendingTitles.get(id);
  if (!pending) {
    pending = lookupCatalogId({kp:String(id)},1)
      .then(result=>result.movies.find(movie=>movie.id===id))
      .finally(()=>pendingTitles.delete(id));
    pendingTitles.set(id,pending);
  }
  return pending;
}
async function sourceSearch(query, page = 1) {
  if (typeof query !== 'string' || (!/^[1-9]\d{0,11}$/.test(query.trim()) && query.trim().length < 2) || query.length > 250 || !Number.isInteger(page) || page < 1 || page > 1000) throw new Error('Введите название, ID или ссылку на фильм');
  const text = query.trim();
  const info = contentInfo(text);
  const id = info?.id || (/^[1-9]\d{0,11}$/.test(text) ? movieId(text) : null);
  if (/^https?:\/\//i.test(text) && !info) return { movies: [], nextPage: null };
  if (id) return lookupCatalogId({ kp: String(id) }, page);
  const [primary, vibix] = await Promise.allSettled([
    metadataRequest({ name: text, list: '1', page: String(page) }, page),
    vibixPage({ name: text, page: String(page) }),
  ]);
  return combineCatalogs(primary, vibix.status === 'fulfilled' ? vibix.value : null);
}

async function lookupCatalogId(params, page) {
  const [primary, extra] = await Promise.allSettled([
    Number(params.kp) >= VIBIX_ID_BASE ? { movies: [], nextPage: null } : metadataRequest(params, page),
    vibixPage({ ...params, page: String(page) }),
  ]);
  return combineCatalogs(primary, extra.status === 'fulfilled' ? extra.value : null);
}

async function externalTitleSearch({ imdb, tmdb, type }) {
  const result = imdb ? await lookupCatalogId({ imdb }, 1) : await metadataRequest({ tmdb }, 1);
  return { nextPage: null, movies: result.movies.filter(movie =>
    (imdb ? movie.imdbId === imdb : movie.tmdbId === tmdb) && (!type || movie.type === type)) };
}

const titleKey = value => (value || '').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]/gu, '');

async function matchPlotTitle({ id, imdb, tmdb, type, title, year }) {
  if (id) {
    const movie = knownMovies.get(id) || await resolveTitle(id).catch(() => null);
    if (movie) return movie;
  }
  for (const external of [imdb && { imdb }, tmdb && { tmdb, type }].filter(Boolean)) {
    const [movie] = (await externalTitleSearch(external).catch(() => ({ movies: [] }))).movies;
    if (movie) return movie;
  }
  if (!title || !year) return undefined;
  const { movies } = await sourceSearch(title.slice(0, 250));
  return movies.find(movie => movie.year === year && (!type || movie.type === type) &&
    [movie.title, movie.original].some(name => titleKey(name) === titleKey(title)));
}

async function searchCatalog(query, page = 1, requestId) {
  if (typeof query !== 'string' || query.length > 500) throw new Error('Введите название, ID или ссылку на фильм');
  const text = query.trim();
  const external = externalTitle(text);
  if (external) return externalTitleSearch(external);
  const words = plotWords(text);
  const singleClue = words.length === 1 && /\p{L}/u.test(words[0]);
  if (page !== 1 || (words.length < 2 && !singleClue) || /^https?:\/\//i.test(text)) return sourceSearch(text, page);
  let titleResult = text.length <= 250 ? await sourceSearch(text).catch(error => ({ error })) : { movies: [], nextPage: null };
  const exactTitle = titleResult.movies?.some(movie => [movie.title, movie.original].some(title => titleKey(title) === titleKey(text)));
  const description = (text.match(/\p{L}+/gu)?.length ?? 0) >= 5;
  if (exactTitle || (titleResult.movies?.length && !singleClue && !description && words.length < 4)) return titleResult;
  // Some providers return unrelated titles for a single name. Require local
  // evidence for those hits, but keep independently verified article matches.
  if (singleClue && titleResult.movies) {
    titleResult = {...titleResult, movies:titleResult.movies.map(movie=>({...movie,nameCandidate:true}))};
  }
  if (titleResult.movies?.length && Number.isSafeInteger(requestId) && win && !win.isDestroyed()) {
    win.webContents.send('kadr:search-phase', requestId, 'description', {query:text,movies:titleResult.movies});
  }
  const movies = await findPlotMovies(text, async url => {
    const response = await chromiumFetch(url, {
      headers: { 'User-Agent': 'NOVA (https://github.com/DeLorean-bot/NOVA)', Accept: 'application/json' },
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) throw new Error('Поиск по сюжету временно недоступен.');
    const body = await response.json();
    if (body.error) throw new Error('Поиск по сюжету временно недоступен.');
    return body;
  }, matchPlotTitle, phase => {
    if (Number.isSafeInteger(requestId) && win && !win.isDestroyed()) {
      win.webContents.send('kadr:search-phase', requestId, phase);
    }
  }).catch(error => {
    if (titleResult.movies?.length) return [];
    throw titleResult.error || error;
  });
  if (!movies.length && titleResult.error) throw titleResult.error;
  const titles = titleResult.movies ?? [];
  const episodes = movies.filter(movie=>movie.episodeMatch);
  return {
    movies: [...episodes,...((description || singleClue) ? [...movies,...titles] : [...titles,...movies])].filter((m,i,list)=>list.findIndex(n=>n.id===m.id)===i),
    nextPage: titleResult.nextPage ?? null,
  };
}

async function sourceBrowse(type, page = 1, options) {
  const params = catalogParams(type, Math.min(page, 1000), options);
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Некорректная страница каталога');
  const vibixParams = { type, page: String(page), order: options?.order || 'date' };
  if (options?.year !== undefined) vibixParams.year = String(options.year);
  if (options?.minYear !== undefined) vibixParams.minYear = String(options.minYear);
  const [primary, vibix] = await Promise.allSettled([
    page <= 1000 ? metadataRequest(params, page).then(result => filterCatalogPage(result, type, options)) : { movies: [], nextPage: null },
    vibixPage(vibixParams),
  ]);
  return combineCatalogs(primary, vibix.status === 'fulfilled' ? vibix.value : null);
}

async function metadataRequest(params, page) {
  const key = new URLSearchParams(params).toString().toLocaleLowerCase('ru');
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.result;
  const pending = metadataPending.get(key);
  if (pending) return pending;
  const request = fetchMetadata(params, page, key);
  metadataPending.set(key, request);
  try { return await request; }
  finally { metadataPending.delete(key); }
}

async function fetchMetadata(params, page, key) {
  if (!metadataBase || Date.now() - metadataAt > 60 * 60 * 1000) {
    endpointPending ??= fetchText(SOURCE + '/titlename.js').then(script => {
      metadataBase = metadataEndpoint(script);
      metadataAt = Date.now();
    }).finally(() => { endpointPending = undefined; });
    await endpointPending;
  }
  const url = new URL(metadataBase);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  let body;
  try { body = JSON.parse(await fetchText(url.href)); }
  catch { throw new Error('Каталог недоступен. Проверьте подключение и повторите.'); }
  const result = metadataPage(body, page);
  for (const movie of result.movies) {
    const previous = knownMovies.get(movie.id);
    knownMovies.set(movie.id, { ...previous, ...movie, cover: previous?.cover || '', ...mergePosterArtwork(movie, previous),
      age: movie.age || previous?.age || '', contentWarnings: movie.contentWarnings?.length ? movie.contentWarnings : previous?.contentWarnings || [],
      premiereDate: movie.premiereDate || previous?.premiereDate });
  }
  searchCache.set(key, { at: Date.now(), result });
  if (searchCache.size > 100) searchCache.delete(searchCache.keys().next().value);
  return result;
}
let viewRect = { x: 16, y: 212, width: 1408, height: 712 };

function cleanMovie(m) {
  let trailer = '';
  try { if (m?.trailer) trailer = webUrl(m.trailer); } catch {}
  return {
    id: movieId(m?.id), type: m.type === 'series' ? 'series' : 'film',
    vibixId: Number.isSafeInteger(m.vibixId) && m.vibixId > 0 && m.vibixId < 100_000_000_000 ? m.vibixId : undefined,
    title: String(m.title || `Фильм ${m.id}`).slice(0, 250), original: String(m.original || '').slice(0, 250),
    year: Number(m.year) || null, rating: Number(m.rating) || null,
    ...mergePosterArtwork(m), cover: m.cover ? webUrl(m.cover) : '',
    age: String(m.age || '').replace(/\D/g, ''),
    contentWarnings: contentWarnings(m.contentWarnings), trailer,
    genres: (Array.isArray(m.genres) ? m.genres : []).map(g => String(g).slice(0, 80)).slice(0, 5),
    description: String(m.description || '').slice(0, 4000),
    seasons: Number.isInteger(m.seasons) && m.seasons > 0 && m.seasons < 10000 ? m.seasons : undefined,
    premiereDate: /^\d{4}-\d{2}-\d{2}$/.test(m.premiereDate||'') ? m.premiereDate : undefined,
    imdbId: /^tt\d{7,10}$/.test(m.imdbId||'')?m.imdbId:'', imdbRating: Number(m.imdbRating)>0&&Number(m.imdbRating)<=10?Number(m.imdbRating):null,
    directors:String(m.directors||'').slice(0,600),actors:String(m.actors||'').slice(0,800),country:String(m.country||'').slice(0,250),runtime:Number(m.runtime)>0&&Number(m.runtime)<2000?Number(m.runtime):null,
  };
}

let currentAccount, activation = Promise.resolve();
async function activateLibrary(id, consent) {
  if (id && currentAccount === id) return true;
  const folder = id && await require('./account-library.cjs').selectLibrary(app.getPath('userData'), id, consent === true);
  if (id && !folder) return false;
  lanSync?.stop();
  for (const key of [...tabs.keys()]) closeTab(key);
  await writeQueue;
  currentAccount = undefined;
  dataFile = undefined;
  syncWriter = randomBytes(16).toString('hex');
  syncRecords = undefined;
  state = { ...{ profile: readProfile(null, nativeImage.createFromDataURL), favorites: [], history: [], releases: [], sites: [], scores: {}, theme: 'light', motion: true, glassBackground: true, taste: cleanTaste({}, cleanMovie), sidebarCollapsed: false }, theme:state.theme, motion:state.motion, glassBackground:state.glassBackground };
  if (!folder) return true;
  const file = path.join(folder, 'library.json');
  try {
    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    if (/^[a-f0-9]{32}$/.test(saved.syncWriter)) syncWriter = saved.syncWriter;
    if (saved.syncRecords) {
      try { syncRecords = librarySync.merge({}, saved.syncRecords); } catch {}
    }
    state.profile = readProfile(saved.profile, nativeImage.createFromDataURL);
    state.theme = saved.theme === 'dark' ? 'dark' : 'light';
    state.motion = saved.motion !== false;
    state.discordEnabled = saved.discordEnabled === true;
    state.glassBackground = saved.glassBackground !== false;
    state.taste = cleanTaste(saved.taste,cleanMovie);
    state.scores = Object.fromEntries(Object.values(saved.scores || {}).flatMap(score => {
      if (!Number.isInteger(score?.value) || score.value < 1 || score.value > 10) return [];
      try { const movie = cleanMovie(score.movie); return [[movie.id, { movie, value: score.value }]]; } catch { return []; }
    }));
    state.creditTimes=creditMemory.restore(saved.creditTimes);
    state.autoNext=saved.autoNext!==false;
    state.intros = saved.intros && typeof saved.intros === 'object' ? saved.intros : {};
    state.sidebarCollapsed = saved.sidebarCollapsed === true;
    state.playbackChoices = Array.isArray(saved.playbackChoices) ? saved.playbackChoices.filter(c => Number.isSafeInteger(c?.id)).slice(0,100) : [];
    state.preferredProvider = typeof saved.preferredProvider === 'string' ? saved.preferredProvider.slice(0, 100) : '';
    state.favorites = (saved.favorites || []).flatMap(m => { try { return [cleanMovie(m)]; } catch { return []; } });
    state.history = (saved.history || []).flatMap(m => { try { return [{ ...cleanMovie(m), openedAt: String(m.openedAt || ''), watchedSeconds: Math.max(0, Math.min(1e8, Number(m.watchedSeconds) || 0)), lastWatchedAt: String(m.lastWatchedAt || ''), watchedDuration: Number(m.watchedDuration) > 600 && Number(m.watchedDuration) < 200000 ? Number(m.watchedDuration) : undefined, episodeWatch:Object.fromEntries(Object.entries(m.episodeWatch || {}).filter(([key,n])=>/^\d{1,5}:\d{1,5}$/.test(key)&&Number.isFinite(n)&&n>0).slice(-100)), watchedRanges: (Array.isArray(m.watchedRanges) ? m.watchedRanges : []).filter(r => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[0] >= 0 && r[1] > r[0] && r[1] < 200000).slice(-300), completed: m.completed === true }]; } catch { return []; } }).slice(0, 80);
    for (const item of state.history) {
      const savedItem = saved.history.find(movie => Number(movie.id) === item.id);
      const position = savedItem?.resumePosition;
      if (typeof savedItem?.resumeSource === 'string') item.resumeSource = savedItem.resumeSource.slice(0,60);
      if (typeof savedItem?.resumeVoice === 'string') item.resumeVoice = savedItem.resumeVoice.trim().slice(0, 100);
      if (typeof savedItem?.resumeQuality === 'string') item.resumeQuality = savedItem.resumeQuality.trim().slice(0, 100);
      if (item.type === 'series') item.resumeEpisode = librarySync.episodeCoordinates(savedItem?.resumeEpisode);
      if ((item.type === 'film' || item.resumeEpisode) && Number.isFinite(position) && position >= 0 && position <= 200000) item.resumePosition = position;
    }
    state.lastPlayer = Number.isSafeInteger(saved.lastPlayer) ? saved.lastPlayer : null;
    state.activity = Array.isArray(saved.activity) ? saved.activity.slice(0,50) : [];
    state.following = saved.following || {};
    state.lists = Array.isArray(saved.lists) ? saved.lists : [];
    state.releases = (saved.releases || []).flatMap(m => { try { return [{ ...cleanMovie(m), addedAt: String(m.addedAt || ''), available: typeof m.available === 'boolean' ? m.available : null, checkedAt: String(m.checkedAt || ''), availableAt: String(m.availableAt || ''), unread: m.unread === true, noticeDismissed: m.noticeDismissed === true }]; } catch { return []; } }).slice(0, 50);
    state.sites = (saved.sites || []).flatMap(s => { try { return [{ id: String(s.id), name: String(s.name).slice(0, 50), url: webUrl(s.url) }]; } catch { return []; } }).slice(0, 20);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const syncFile = path.join(folder, 'lan-sync');
  lanSync = createLanSync({
    readConfig: async () => {
      try { return JSON.parse(safeStorage.decryptString(await fs.readFile(syncFile))); } catch { return null; }
    },
    writeConfig: async value => {
      if (value === null) { await fs.rm(syncFile, { force: true }); return; }
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Безопасное хранилище недоступно.');
      await fs.writeFile(syncFile + '.tmp', safeStorage.encryptString(JSON.stringify(value)));
      await fs.rename(syncFile + '.tmp', syncFile);
    },
    exchange: async incoming => {
      if (currentAccount !== id) throw Error("Inactive account");
      const current = librarySync.observe(syncRecords || {}, state, syncWriter);
      const merged = librarySync.merge(current, incoming);
      const next = librarySync.apply(merged, state);
      if (JSON.stringify(syncRecords) !== JSON.stringify(merged)) {
        Object.assign(state, next);
        syncRecords = merged;
        await save();
        emit();
      }
      return syncRecords || current;
    },
  });

  dataFile = file;
  currentAccount = id;
  await lanSync.restore().catch(() => {});
  checkReleases().catch(() => {});
  return true;
}
function save() {
  if (!dataFile) return writeQueue;
  const target = dataFile;
  if (syncRecords) syncRecords = librarySync.observe(syncRecords, state, syncWriter);
  const payload = JSON.stringify({ ...state, syncRecords, syncWriter }, null, 2);
  writeQueue = writeQueue.catch(() => {}).then(async () => {
    await fs.writeFile(target + '.tmp', payload, 'utf8');
    await fs.rename(target + '.tmp', target);
  });
  return writeQueue;
}

const {resumeTime,newEpisode}=require('./watch-assist.cjs');
const sleepTimer = require('./sleep-timer.cjs');

function tabState(t) {
  const wc = t.view.webContents;
  return {
    id: t.id, title: t.title, url: wc.getURL() || t.url, loading: wc.isLoading(),
    canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward(),
    error: t.error || '', detected: contentInfo(wc.getURL()), kind: t.kind,
    adblock: { enabled: true, blocked: t.blocked },
    sleepUntil: t.sleep?.until, introAction: t.introAction || null, movie: t.movie || null,
    playback: t.playback || null,
    providers: (t.providers || []).map(p => ({ name: p.name, translations: p.translations.map(x => ({ name: x.name, quality: x.quality })) })),
    provider: t.provider || 0, translation: t.translation ?? -1,
  };
}

function snapshot() {
  return { ...state, community: community && { ...community.state, github: gistCommunity?.state }, tabs: [...tabs.values()].filter(tab => !tab.preview).map(tabState), active, source: SOURCE, immersive: immersive(), customCaption: process.platform === 'win32', maximized: Boolean(win && !win.isDestroyed() && win.isMaximized()), fullscreen: Boolean(win && !win.isDestroyed() && win.isFullScreen()) };
}
function emit() { if (win && !win.isDestroyed()) win.webContents.send('kadr:state', snapshot()); }

function connectCommunity() {
  if (community.state.configured) {
    clearInterval(communityTimer);
    void community.flush();
  } else if (!testProfile && !communityDiscovery && net.isOnline()) {
    communityDiscovery = discoverCommunity(chromiumFetch).then(origin => community.configure(origin)).catch(() => {})
      .finally(() => { communityDiscovery = null; if (community.state.configured) clearInterval(communityTimer); });
  }
}
function immersive() {
  const tab = tabs.get(active);
  return Boolean(win && !win.isDestroyed() && win.isFullScreen() && tab && (tab.kind === 'player' || tab.htmlFullscreen));
}
// Chromium can consume the physical Escape key before before-input-event in
// an embedded fullscreen frame. Own this key only while our window is focused
// and fullscreen; release it immediately on blur or fullscreen exit.
function syncEscapeShortcut() {
  const enabled = win && !win.isDestroyed() && win.isFullScreen() && win.isFocused();
  for (const key of ['Escape', 'F11']) {
    if (!enabled || (key === 'Escape' && concealed)) globalShortcut.unregister(key);
    else if (!globalShortcut.isRegistered(key)) globalShortcut.register(key, () => {
      if (win && !win.isDestroyed() && win.isFocused()) { if(nativeMenus?.isOpen())nativeMenus.close(null,true);else exitFullscreen(); }
    });
  }
}
function enterFullscreen() {
  if (!win || win.isDestroyed() || fullscreenExit) return;
  if (!fullscreenWanted) fullscreenRestore = { maximized: win.isMaximized(), bounds: win.getNormalBounds() };
  fullscreenWanted = true;
  const tab = tabs.get(active);
  if (tab && !tab.view.webContents.isDestroyed()) tab.view.webContents.setBackgroundThrottling(false);
  win.setFullScreen(true); syncEscapeShortcut(); layout(); emit();
}
function leaveHtmlFullscreen(wc) {
  if (!wc || wc.isDestroyed() || wc.isCrashed()) return Promise.resolve();
  try {
    // Exit the ancestor document once. Its fullscreen element is the iframe;
    // the DOM API also unwinds its descendants. Concurrent exits in every
    // frame race Chromium's native-window restoration on maximized windows.
    return Promise.race([
      wc.mainFrame.executeJavaScript('(async () => { if (document.fullscreenElement) await document.exitFullscreen(); })()').catch(() => {}),
      new Promise(resolve => { const timer = setTimeout(resolve, 1000); timer.unref(); }),
    ]);
  } catch { return Promise.resolve(); }
}
function exitFullscreen() {
  if (fullscreenExit) return fullscreenExit;
  fullscreenWanted = false;
  const tab = tabs.get(active);
  if (tab) tab.htmlFullscreen = false;
  const wc = tab?.view.webContents;
  const previous = fullscreenRestore;
  fullscreenRestore = null;
  fullscreenExit = leaveHtmlFullscreen(wc).then(() => {
    if (!win || win.isDestroyed()) return;
    win.setFullScreen(false);
    if (previous?.maximized && !win.isMaximized()) win.maximize();
    else if (previous && !previous.maximized && !win.isMaximized()) win.setBounds(previous.bounds);
    // Restore the saved normal player rectangle before relying on a renderer
    // ResizeObserver. Otherwise the native video can cover the entire shell.
    layout(); emit(); syncEscapeShortcut();
  }).finally(() => { fullscreenExit = null; });
  return fullscreenExit;
}
function toggleFullscreen() {
  if (fullscreenExit) return;
  if (win.isFullScreen() || fullscreenWanted || tabs.get(active)?.htmlFullscreen) exitFullscreen();
  else enterFullscreen();
}

function syncPlayerFullscreenControl() {
  const tab = tabs.get(active);
  const contents = tab?.kind === 'player' && tab.view.webContents;
  if (!contents || contents.isDestroyed() || contents.isCrashed()) return;
  for (const frame of contents.mainFrame.framesInSubtree) {
    try { frame.send('nova:player-fullscreen-state', immersive()); } catch {}
  }
}

async function fetchText(url) {
  let response;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      response = await chromiumFetch(url, { signal: AbortSignal.timeout(25000), headers: { Accept: 'application/json, text/plain, */*', Referer: SOURCE + '/' } });
      if (![429, 503].includes(response.status) || attempt === 2) break;
      await response.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  catch { throw new Error('Не удалось связаться с источником. Проверьте подключение и повторите.'); }
  if (!response.ok) throw new Error(`Источник ответил ${response.status}. Попробуйте позже.`);
  let text;
  try { text = await response.text(); }
  catch { throw new Error('Соединение с источником прервалось. Повторите запрос.'); }
  if (text.length > 4_000_000) throw new Error('Слишком большой ответ источника');
  return text;
}

const playersFor = createPlayerLookup(async id => {
  const body = JSON.parse(await fetchText(`${API}/api/players?kinopoisk=${movieId(id)}`));
  if (!Array.isArray(body.data)) throw new Error('Не удалось проверить доступные плееры.');
  return normalizePlayers(body.data);
});

function playbackWarningContext() {
  const tab = tabs.get(active);
  if (concealed || tab?.kind !== 'player' || !(tab.warningUntil > Date.now())) return null;
  return { id: tab.id, view: tab.view, model: {
    language, theme: state.theme, motion: state.motion, age: tab.movie.age, warnings: tab.movie.contentWarnings,
    label: uiText('Возрастное ограничение'),
  } };
}

function endPlaybackWarning(tab) {
  if (!tab?.warningUntil) return;
  tab.warningUntil = 0;
  clearTimeout(tab.warningTimer);
  playbackWarning?.sync();
}

function maybeShowPlaybackWarning(tab, facts) {
  if (facts?.paused) return endPlaybackWarning(tab);
  if (tab.warningStarted || !facts?.played || !facts.width || facts.ready < 2 ||
      (!tab.movie.age && !tab.movie.contentWarnings?.length)) return;
  tab.warningStarted = Date.now();
  tab.warningUntil = tab.warningStarted + 5500;
  tab.warningTimer = setTimeout(() => endPlaybackWarning(tab), 5500);
  tab.warningTimer.unref();
  playbackWarning?.sync();
}

function scheduleWarningProbe(tab) {
  if (tab?.kind !== 'player' || tab.id !== active || concealed || tab.warningStarted ||
      (!tab.movie.age && !tab.movie.contentWarnings?.length)) return;
  const revision = ++warningRevision;
  clearTimeout(warningProbeTimer);
  const view = tab.view;
  warningProbeTimer = setTimeout(async () => {
    const facts = await videoFacts(view.webContents).catch(() => null);
    if (revision !== warningRevision) return;
    warningProbeTimer = undefined;
    if (active === tab.id && tab.view === view && !concealed) maybeShowPlaybackWarning(tab, facts);
  }, 90);
  warningProbeTimer.unref();
}

function clearWarningProbe(tab) {
  if (tab && tab.id !== active) return;
  warningRevision++;
  clearTimeout(warningProbeTimer);
  warningProbeTimer = undefined;
}

function introEpisode(tab,facts) {
  if (tab.movie?.type !== 'series' || tab.providers?.[tab.provider]?.name?.toLowerCase() === 'vibix' ||
      !facts?.episode || !facts.width || facts.duration < 300 || facts.time > 780) return null;
  const {season,episode} = facts.episode;
  return [tab.movie.id,season,episode].join('/');
}
const autoNext=require('./next-episode.cjs');
const creditMemory=require('./credit-memory.cjs');
const { detectRoll }=require('./credit-roll.cjs');
function checkSeason(tab,item,facts) {
  if (!facts.episode || item?.type!=='series' || tab.seasonLookup) return;
  tab.seasonLookup=true;
  const json=async url=>{
    const response=await chromiumFetch(url,{signal:AbortSignal.timeout(7500)});
    if(!response.ok)throw Error();
    return response.json();
  };
  void (async()=>{
    const imdb=item.imdbId || knownMovies.get(item.id)?.imdbId ||
      (await resolveTitle(item.id))?.imdbId;
    if(!/^tt[0-9]{7,10}$/.test(imdb) || tabs.get(tab.id)!==tab)return;
    const show=await json('https://api.tvmaze.com/lookup/shows?imdb='+imdb);
    if(!Number.isSafeInteger(show.id))return;
    const episodes=await json('https://api.tvmaze.com/shows/'+show.id+'/episodes');
    const ends=new Map();
    for(const entry of episodes) if(entry.season>0 && entry.number>0) ends.set(entry.season,Math.max(ends.get(entry.season)||0,entry.number));
    const available=new Set(episodes.filter(e=>e.airstamp && Date.parse(e.airstamp)<=Date.now()).map(e=>e.season+':'+e.number));
    tab.seasonInfo={ends,available,last:Math.max(...ends.keys()),ended:show.status==='Ended'};
  })().catch(()=>{});
}
async function pollPlayback() {
  if (pollingPlayback) return;
  const tab = tabs.get(active);
  if (!tab || tab.kind !== 'player' || tab.view.webContents.isDestroyed()) return;
  pollingPlayback = true;
  try {
    const now = Date.now(), previous = tab.playback, revision = warningRevision;
    const view = tab.view, targetUrl = tab.targetUrl;
    const facts = await videoFacts(view.webContents);
    if (tabs.get(tab.id) !== tab || tab.view !== view || active !== tab.id || tab.targetUrl !== targetUrl) return;
    if(tab.nextOffer && !autoNext.valid(tab.nextOffer,facts))autoNext.cancel(tab);
    if (tab.resume && (now > tab.resume.expires || facts?.played || facts?.time > 2)) tab.resume = undefined;
    if (tab.resume && (!tab.resume.episode || facts?.episode) && facts?.duration > 600 && facts.ready >= 2 && facts.width) {
      const resume = tab.resume;
      tab.resume = undefined;
      if (await restorePosition(facts, resume)) return;
    }
    if (revision === warningRevision && !warningProbeTimer && !concealed) maybeShowPlaybackWarning(tab, facts);
    const key = introEpisode(tab,facts);
    const segment = key && state.intros?.[key];
    const inside = segment && facts.time >= segment.start && facts.time < segment.end - 1 &&
      Math.abs(facts.duration - segment.duration) <= 3;
    if (key !== tab.introEpisode) { tab.markStart = undefined; tab.introEpisode = key; tab.skippedIntro = false; }
    const action = !key ? null : inside ? 'skip' : tab.markStart != null ? 'end' : facts.time < 600 ? 'start' : null;
    if (tab.introAction !== action) { tab.introAction = action; emit(); }
    if (inside && segment.auto && !facts.paused && !tab.skippedIntro) tab.skippedIntro = await seekIntro(facts,segment.end);
    const elapsed = Math.min(10, (now - (tab.probedAt || now)) / 1000);
    const delta = playedDelta(previous, facts, elapsed);
    if (tabs.get(active) !== tab || tab.view !== view || tab.targetUrl !== targetUrl) return;
    tab.probedAt = now; tab.playback = facts;
    if (facts?.paused !== previous?.paused || facts?.rate!==previous?.rate || facts?.duration!==previous?.duration ||
        (facts && previous && Math.abs(facts.time-previous.time)>Math.max(8,elapsed*3))) {
      if(win && !win.isDestroyed()) win.webContents.send('kadr:tab',tabState(tab));
    }
    if (!testProfile && state.discordEnabled) discord.sample({id: discordId, enabled:true},tab,facts,delta);
    const item = state.history.find(m => m.id === tab.movie?.id);
    if (delta > 0 && tab.movie) {
      if (item) {
        Object.assign(item, watchProgress(item, previous, facts, elapsed, now));
        const voice = tab.providers?.[tab.provider]?.translations[tab.translation];
        item.resumeVoice = facts.voice || voice?.name || undefined;
        item.resumeQuality = facts.quality || voice?.quality || undefined;
      }
      if (item && now - lastProgressSave > 15000) { lastProgressSave = now; await save(); emit(); }
    }
    if (!item || !facts || tabs.get(active)!==tab || tab.view!==view || tab.targetUrl!==targetUrl) return;
    const episode = facts.episode;
    const season = item.type==='series' && episode?.season;
    if (season && facts.time>facts.duration*.7) checkSeason(tab,item,facts);
    const info=tab.seasonInfo;
    if(season && info?.ends.has(season)){
      facts.seasonFinale=info.ends.get(season)===episode.episode && (info.ended || season<info.last || facts.seasonFinale);
      facts.finalEpisode=info.ended && season===info.last && facts.seasonFinale;
    }
    const keyForRoll=[view.webContents.id,Math.round(facts.duration),season,episode?.episode].join('/');
    const tail=facts.duration-facts.time;
    const edition=creditMemory.edition(item,facts,tab.providers?.[tab.provider]?.name);
    const rows=state.creditTimes||[];
    const start=creditMemory.prediction(rows,edition);
    const suppressed=creditMemory.rejected(rows,edition,facts.time);
    const predicted=!concealed && !suppressed && !tab.finishOffered && creditMemory.due(start,facts,delta);
    tab.closeToCredits=!tab.finishOffered && !facts.paused && (tail<10 || (start!=null && start-facts.time<9 && facts.time<start+3));
    // Consume a visual match only after continuous playback on the same stream.
    // A seek, pause or provider change invalidates the pending match.
    const detected=!suppressed && delta>0 && tab.roll?.key===keyForRoll && facts.time>tab.roll.time && facts.time-tab.roll.time<12;
    facts.credits=detected || predicted;
    const creditAt=detected ? tab.roll.start : start;
    if(detected && edition){
      const updated=creditMemory.remember(rows,edition,creditAt);
      if(updated!==rows){state.creditTimes=updated;void save().catch(()=>{});}
    }
    tab.roll=undefined;
    const scanTail = facts.duration>600 && tail>0 && tail<=Math.min(1500,facts.duration*.30);
    tab.scanTail=scanTail && !facts.paused && !tab.finishOffered;
    if (!tab.scanTail || !delta || tab.creditContext?.key!==keyForRoll) {
      tab.creditContext={key:keyForRoll,history:[[],[]]};
    }
    if (tab.scanTail && !suppressed && !concealed && !facts.encrypted && !facts.seeking && facts.width && !facts.credits &&
        !tab.scanningRoll && !tab.creditContext.matched && now-(tab.lastCreditScan||0)>=1550 &&
        view.getVisible() && win?.isVisible() && !win.isMinimized()) {
      tab.lastCreditScan=now;
      tab.scanningRoll=true;
      const context=tab.creditContext;
      const current=()=>win?.isVisible() && !win.isMinimized() && view.getVisible() && tab.creditContext===context && tabs.get(active)===tab && tab.view===view && !concealed && tab.targetUrl===targetUrl &&
        !view.webContents.isDestroyed() && !tab.playback?.paused && !tab.playback?.seeking &&
        tab.playback?.time>=facts.time && tab.playback.time-facts.time<6;
      void detectRoll(view.webContents,current,{history:context.history,time:facts.time,movie:item,cache:context}).then(found=>{
        if(found && current()){
          const onset=creditMemory.onset(context.history,facts.time);
          tab.roll={key:keyForRoll,time:facts.time,start:onset};
          // Re-read the clock to check for a seek before moving the player.
          setTimeout(pollPlayback,180);
        }
      }).catch(error=>console.warn('Credits scan unavailable',error.message))
        .finally(()=>{tab.scanningRoll=false});
    }
    if(detected)tab.creditContext.matched=true;
    const played = season ? item.episodeWatch?.[season+':'+episode.episode] || 0 : 0;
    if (season && played>=120 && delta>0) newEpisode(tab,season+":"+episode.episode);
    const nearEnd = facts.duration>600 && !facts.seeking && delta>0 &&
      (facts.ended || facts.credits || (delta>0 && facts.time>=facts.duration-3));
    if(season && nearEnd && (played>=120 || facts.credits) && state.autoNext!==false && !concealed){
      const current=()=>tabs.get(active)===tab && tab.view===view && tab.targetUrl===targetUrl &&
        !concealed && state.autoNext!==false && !win?.isMinimized();
      void autoNext.offer(tab,facts,current,language==='en',state.motion!==false,loadRemote).catch(()=>{});
    }
    const seasonEnd = season && nearEnd && (played>=120 || facts.credits) && (facts.seasonFinale || facts.finalEpisode);
    const finished = !tab.finishOffered && reachedFinale(item, facts, delta) && (!season || played>=120 || facts.credits);
    if (active === tab.id && (finished || (seasonEnd && !tab.offeredSeasons?.has(season)))) {
      tab.creditOffer=facts.credits && edition ? {edition,start:creditAt,season,wasDone:item.completed===true} : null;
      if (finished) { tab.finishOffered = true; item.completed = true; }
      if (seasonEnd) (tab.offeredSeasons ??= new Set()).add(season);
      if ((seasonEnd || !state.scores[item.id]) && !concealed && win && !win.isDestroyed()) {
        win.webContents.send('kadr:watch-finished', item, seasonEnd ? season : undefined, Boolean(finished), Boolean(state.scores[item.id]), Boolean(tab.creditOffer));
      }
      await save(); emit();
    }
  } catch {} finally { pollingPlayback = false; }
}

const following = require('./following.cjs');
const checkingLibrary=new WeakSet();
async function checkLibrary(account) {
  const profile = state;
  const current = () => profile === state && account === currentAccount;
  const json = async url => {
    const response = await chromiumFetch(url,{signal:AbortSignal.timeout(7500)});
    if (!response.ok) throw new Error('Episode lookup failed');
    return response.json();
  };
  for (const movie of following.candidates(profile, Date.now()).slice(0,24)) {
    if (!current()) return;
    try {
      let next;
      if (movie.type === 'series') {
        const imdb = movie.imdbId || (await resolveTitle(movie.id))?.imdbId;
        if (current() && imdb) next = await following.latestEpisode(imdb, json);
      } else next = {available:Boolean(movie.vibixId || knownMovies.get(movie.id)?.vibixId) ||
        (movie.id < VIBIX_ID_BASE && (await playersFor(movie.id,true)).length > 0)};
      if (!current()) return;
      if (!following.candidates(state,Date.now()).some(m => m.id === movie.id)) continue;
      if (next) {
        const notice = following.update(state,movie,next,Date.now());
        if (notice) {
          emit();
          if (!testProfile && Notification.isSupported()) {
            const alert = new Notification({title:movie.title,body:notice.noticeText,icon:iconFile()});
            alert.on('click',()=>{ if(current() && win && !win.isDestroyed()){win.show();win.focus();win.webContents.send('kadr:show-notice',movie);} });
            alert.show();
          }
        }
      } else {
        state.following ??= {};
        state.following[movie.id] = {...state.following[movie.id],at:Date.now()};
      }
    } catch {
      if (!current()) return;
      state.following ??= {};
      state.following[movie.id] = {...state.following[movie.id],at:Date.now()};
    }
    await new Promise(resolve=>setTimeout(resolve,1300));
  }
  if (current() && state.following) await save();
}

async function checkReleases(force = false) {
  if (!currentAccount) return;
  if (!force && !checkingLibrary.has(state)) {
    const profile=state;
    checkingLibrary.add(profile);
    checkLibrary(currentAccount).catch(()=>{}).finally(()=>checkingLibrary.delete(profile));
  }
  if (checkingReleases) return;
  const account = currentAccount;
  checkingReleases = true;
  try {
    for (const item of [...state.releases]) {
      if (!force && item.checkedAt && Date.now() - Date.parse(item.checkedAt) < 30 * 60 * 1000) continue;
      try {
        const available = (await playersFor(item.id, true)).length > 0;
        if (account !== currentAccount) return;
        const index = state.releases.findIndex(m => m.id === item.id);
        if (index < 0) continue;
        const updated = releaseTransition(state.releases[index], available, new Date().toISOString());
        state.releases[index] = updated;
        if (!testProfile && available && item.available !== true && Notification.isSupported()) {
          const notification = new Notification({ title: uiText('Можно смотреть в NOVA'), body: item.title, icon: iconFile() });
          notification.on('click', () => { if (win && !win.isDestroyed()) { win.show(); win.focus(); win.webContents.send('kadr:show-releases'); } });
          notification.show();
        }
      } catch { const current = state.releases.find(m => m.id === item.id); if (current) current.error = 'Проверка не удалась. Повторим позже.'; }
      await save(); emit();
      await new Promise(resolve => setTimeout(resolve, 1200));
    }

  } finally { checkingReleases = false; }
}

async function restrictions() {
  if (blacklist && Date.now() - blacklistTime < 60 * 60 * 1000) return blacklist;
  blacklistPending ??= refreshRestrictions().finally(() => { blacklistPending = undefined; });
  return blacklistPending;
}

async function refreshRestrictions() {
  try {
    blacklist = parseBlacklist(await fetchText(SOURCE + '/blacklist.js'));
    blacklistTime = Date.now();
    await fs.writeFile(path.join(app.getPath('userData'), 'restrictions.json'), JSON.stringify({ at: blacklistTime, ids: [...blacklist] })).catch(() => {});
  } catch (error) {
    if (!blacklist || Date.now() - blacklistTime > 24 * 60 * 60 * 1000) throw new Error('Не удалось проверить доступность каталога у источника. Проверьте интернет.');
  }
  return blacklist;
}

async function catalog(type, page) {
  if (!['films', 'series'].includes(type) || !Number.isInteger(page) || page < 1 || page > 34) throw new Error('Некорректная страница каталога');
  const key = `${type}-${page}`;
  const cached = catalogCache.get(key);
  if (cached && Date.now() - cached.at < 15 * 60 * 1000) return cached.result;
  if (pendingCatalog.has(key)) return pendingCatalog.get(key);
  const pending = loadCatalogPage(type, page, key).finally(() => pendingCatalog.delete(key));
  pendingCatalog.set(key, pending);
  return pending;
}

const pendingCatalog = new Map();
async function loadCatalogPage(type, page, key) {
  const [blocked, raw] = await Promise.all([
    restrictions(),
    fetchText(`${API}/api/popular?type=${type}&page=${page}`),
  ]);
  const body = JSON.parse(raw);
  if (!Array.isArray(body.data?.items)) throw new Error('Источник вернул неизвестный формат каталога');
  const movies = body.data.items.filter(item => !blocked.has(Number(item.id))).flatMap(item => {
    try { const movie = normalizeMovie(item); knownMovies.set(movie.id, movie); return [movie]; } catch { return []; }
  });
  const result = { movies, total: Number(body.data.total) || 0, hasMore: page < 34 && body.data.items.length > 0 && page * 30 < (Number(body.data.total) || 1000) };
  catalogCache.set(key, { at: Date.now(), result });
  return result;
}

let miniOwner = null, resizeTimer, resizeStart
function animatePlayer(tab) {
  clearInterval(resizeTimer)
  resizeStart = null
  if (!tab || state.motion === false || !tab.view.getVisible()) return
  resizeStart = { id:tab.id, rect:tab.view.getBounds(), time:performance.now() }
  resizeTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !resizeStart || active!==tab.id || performance.now()-resizeStart.time>=340) {
      clearInterval(resizeTimer)
      resizeStart=null
    }
    layout()
  },16)
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const { width, height } = win.getContentBounds();
  const fullscreen = immersive();
  for (const tab of tabs.values()) {
    const view = tab.view;
    const mini = tab.id === active && miniOwner === active && concealed && tab.kind === "player"
    const visible = tab.preview
      ? Boolean(concealed && tab.previewOwner === active && tab.previewRect?.width && tab.previewRect?.height)
      : mini || shouldShowEmbeddedView(tab.id, active, concealed);
    if (visible) {
      const radius = mini || tab.preview ? 14 : fullscreen ? 0 : 16;
      if (tab.radiusView !== view || tab.radius !== radius) {
        view.setBorderRadius(radius);
        tab.radiusView = view;
        tab.radius = radius;
      }
      const rect = tab.preview ? tab.previewRect : viewRect;
      const next = fullscreen && !tab.preview ? { x: 0, y: 0, width, height } : {
        x: Math.min(rect.x, width), y: Math.min(rect.y, height),
        width: Math.max(1, Math.min(rect.width, width - rect.x)),
        height: Math.max(1, Math.min(rect.height, height - rect.y)),
      };
      if (mini) {
        const w=Math.round(Math.min(340,width*.28,height*.42))
        const h=Math.round(w*9/16)
        Object.assign(next,{x:width-w-20,y:height-h-20,width:w,height:h})
      }
      if (resizeStart?.id===tab.id) {
        const t=Math.min(1,(performance.now()-resizeStart.time)/340)
        const eased=t*t*(3-2*t)
        for(const key of ['x','y','width','height']) next[key]=Math.round(resizeStart.rect[key]*(1-eased)+next[key]*eased)
      }
      const before = view.getBounds();
      if (next.x !== before.x || next.y !== before.y || next.width !== before.width || next.height !== before.height) view.setBounds(next);
    }
    if (view.getVisible() !== visible) view.setVisible(visible);
  }
  playbackWarning?.sync();
}

function activate(id) {
  if (active !== id) { sleepTimer.cancel(tabs.get(active)); autoNext.cancel(tabs.get(active)); discord.clear(); miniOwner=null; }
  if (immersive() && tabs.get(id)?.kind !== 'player') exitFullscreen();
  if (active !== id) closeTrailerPreview();
  if (active !== id && tabs.get(active)?.kind === 'player') {
    const wc = tabs.get(active).view.webContents;
    if (!wc.isDestroyed()) for (const frame of wc.mainFrame.framesInSubtree) {
      frame.executeJavaScript("document.querySelectorAll('video').forEach(video=>video.pause())").catch(()=>{});
    }
    void save().catch(()=>{});
  }
  clearWarningProbe(tabs.get(active));
  active = id; layout(); emit();
  syncPlayerFullscreenControl();
  scheduleWarningProbe(tabs.get(id));
}

function providerHost(provider) {
  return ['alloha', 'turbo', 'veoveo'].includes(provider?.name.toLowerCase()) ? `${SOURCE}/` : '';
}

function remoteTab({ title, url, kind = 'site', movie = null, providers = [], translation = -1, embedTrailer = true, previewRect }) {
  const id = `tab-${nextTab++}`;
  const hostUrl = kind === 'trailer' && embedTrailer ? `${SOURCE}/` : kind === 'player' ? providerHost(providers[0]) : '';
  const t = { id, title, url, hostUrl, targetUrl: url, kind, movie, providers, provider: 0, translation, error: '', blocked: 0, recoveryAttempts: 0 };
  if (previewRect) { t.preview = true; t.previewOwner = active; t.previewRect = previewRect; }
  tabs.set(id, t);
  attachRemoteView(t);
  if (t.preview) layout(); else activate(id);
  loadRemote(t);
  return id;
}

function switchPlayback(t, provider, translation, manual) {
  autoNext.cancel(t);
  if (active === t.id) discord.clear();
  const p = t.providers[provider];
  clearWarningProbe(t);
  clearTimeout(t.recoveryTimer); t.recoveryAttempts = 0;
  const old = state.history.find(item => item.id === t.movie?.id);
  const episode = t.playback?.episode || old?.resumeEpisode;
  const time = t.playback?.time ?? old?.resumePosition;
  if (old) old.resumeSource = p.name;
  t.provider = provider; t.translation = translation; t.error = ''; t.playback = null; t.probedAt = 0; t.resume = undefined;
  const url = translation === -1 ? p.url : p.translations[translation].url;
  t.targetUrl = t.movie?.type === 'series' && episode ? librarySync.collapsEpisodeUrl(url, episode, time) || url : url;
  if ((t.movie?.type === 'film' || episode) && time > 5 && !old?.completed) t.resume = { episode, time, expires: Date.now() + 45000 };
  t.hostUrl = providerHost(p);
  if (manual) {
    t.failedProviders = new Set();
    if (t.movie) state.playbackChoices = playbackChoice.remember(state.playbackChoices || [], t.movie.id, p, translation);
    state.preferredProvider = p.name;
    save().catch(() => {});
  }
  const wc = t.view.webContents;
  if (t.recovering || wc.isCrashed()) { rebuildRemote(t); return; }
  loadRemote(t);
  emit();
}

function loadRemote(t) {
  const wc = t.view.webContents;
  if (t.hostUrl && wc.getURL() === t.hostUrl && !wc.isLoadingMainFrame()) {
    mountHostedEmbed(t, wc);
    return;
  }
  wc.loadURL(t.hostUrl || t.targetUrl, t.hostUrl ? undefined : t.kind === 'player' ? { httpReferrer: SOURCE + '/' } : undefined).catch(() => {});
}

function mountHostedEmbed(tab, wc) {
  // The source homepage supplies the iframe origin when individual movie routes
  // are unavailable. Providers such as Alloha require that browser context.
  wc.executeJavaScript(`(() => {
    if (location.href !== ${JSON.stringify(tab.hostUrl)}) return;
    const url = ${JSON.stringify(tab.targetUrl)};
    const existing = document.getElementById('kadr-player-frame');
    if (existing) { if (existing.src !== url) existing.src = url; return; }
    const frame = document.createElement('iframe'); frame.id = 'kadr-player-frame';
    frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture'; frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin'; frame.src = url;
    const style = document.createElement('style'); style.textContent = 'html,body{margin:0!important;padding:0!important;overflow:hidden!important;background:#000!important;width:100%!important;height:100%!important}#kadr-player-frame{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;border:0!important;z-index:2147483647!important;display:block!important}';
    document.head.appendChild(style); document.body.replaceChildren(frame);
  })()`).catch(() => {});
}

function rebuildRemote(t) {
  clearTimeout(t.recoveryTimer);
  if (tabs.get(t.id) !== t || !win || win.isDestroyed()) return;
  clearWarningProbe(t);
  const old = t.view;
  t.recovering = false; t.error = ''; t.playback = null; t.probedAt = 0;
  // Detach listeners before closing: a late event from the old renderer must
  // never change the replacement tab or spend another recovery attempt.
  old.webContents.removeAllListeners();
  win.contentView.removeChildView(old);
  if (!old.webContents.isDestroyed()) old.webContents.close();
  attachRemoteView(t); layout(); emit(); loadRemote(t);
}

let diagnosticQueue = Promise.resolve();
function recordRendererExit(t, details) {
  const entry = { at: new Date().toISOString(), version: app.getVersion(), tab: t.id,
    movieId: t.movie?.id, provider: t.providers[t.provider]?.name,
    reason: details.reason, exitCode: details.exitCode, attempt: t.recoveryAttempts,
    playback: t.playback || null };
  diagnosticQueue = diagnosticQueue.catch(() => {}).then(async () => {
    const file = path.join(app.getPath('userData'), 'renderer-exits.jsonl');
    const previous = await fs.readFile(file, 'utf8').catch(() => '');
    await fs.writeFile(file, [...previous.trim().split('\n').filter(Boolean).slice(-99), JSON.stringify(entry)].join('\n') + '\n');
  }).catch(() => {});
}

function attachRemoteView(t) {
  const { id, kind } = t;
  const view = new WebContentsView({ webPreferences: {
    preload: path.join(__dirname, 'player-preload.cjs'),
    partition: 'persist:kadr-sites', sandbox: true, contextIsolation: true,
    nodeIntegration: false, webSecurity: true, allowRunningInsecureContent: false,
    nodeIntegrationInSubFrames: kind === 'player',
    additionalArguments: kind === 'player' ? ['--nova-player-view'] : [],
    disableHtmlFullscreenWindowResize: true,
    autoplayPolicy: 'document-user-activation-required',
  } });
  view.setBackgroundColor('#0b0b0d');
  t.view = view;
  win.contentView.addChildView(view);
  const wc = view.webContents;
  if (kind === 'player') {
    wc.setZoomMode('disabled');
    wc.ipc.on('nova:player-fullscreen-button', event => {
      if (event.sender === wc && event.senderFrame && active === id && tabs.get(id)?.view === view && !concealed) toggleFullscreen();
    });
  }
  wc.on('before-mouse-event', (event, input) => {
    if (input.type === 'mouseDown') nativeMenus?.close(null, false);
    if (kind !== 'player' || active !== id || concealed || !['mouseDown', 'mouseUp'].includes(input.type) ||
        !isPlayerDoubleClick(input, view.getBounds())) return;
    event.preventDefault();
    if (input.type === 'mouseDown') toggleFullscreen();
  });
  // Keep the renderer's UA and the network UA identical and ASCII-only.
  // Embedded CDN requests failed with the original app UA and succeeded
  // with a browser-compatible UA in the playback integration check.
  wc.setUserAgent(session.fromPartition('persist:kadr-sites').getUserAgent());
  // Navigation bursts affect one tab. Avoid cloning the whole library on each event.
  let pendingNotice = false;
  const notify = () => {
    if (pendingNotice || t.preview) return;
    pendingNotice = true;
    setImmediate(() => {
      pendingNotice = false;
      if (tabs.get(id) !== t || t.view !== view || wc.isDestroyed() || !win || win.isDestroyed()) return;
      win.webContents.send('kadr:tab', tabState(t));
    });
  };
  wc.on('did-start-loading', () => { t.error = ''; notify(); });
  wc.on('did-stop-loading', notify);
  wc.on('did-navigate', notify);
  wc.on('did-navigate-in-page', notify);
  wc.on('dom-ready', () => {
    if (t.hostUrl && wc.getURL() === t.hostUrl) mountHostedEmbed(t, wc);
  });
  wc.on('enter-html-full-screen', () => {
    if (kind !== 'player') {
      t.htmlFullscreen = true;
      if (active === id) enterFullscreen();
      return;
    }
    if (t.leavingPlayerDomFullscreen) return;
    // The embedded control asks Chromium to fullscreen a video or wrapper.
    // Let NOVA size the whole view and leave the provider in its normal layout.
    const current = () => active === id && tabs.get(id) === t && t.view === view && !concealed;
    const leaving = current() && (fullscreenWanted || win.isFullScreen());
    t.leavingPlayerDomFullscreen = true;
    if (current() && !leaving) enterFullscreen();
    void leaveHtmlFullscreen(wc).then(() => {
      if (leaving && current()) return exitFullscreen();
    }).finally(() => { t.leavingPlayerDomFullscreen = false; });
  });
  wc.on('leave-html-full-screen', () => {
    if (kind === 'player') return;
    t.htmlFullscreen = false;
    if (active === id && !fullscreenExit) exitFullscreen();
  });
  wc.on('did-start-navigation', (_event, _url, inPlace, isMainFrame) => {
    if (isMainFrame) {
      t.blocked = 0;
      if (!inPlace) clearWarningProbe(t);
    }
  });
  if (kind === 'player') {
    wc.on('media-paused', () => endPlaybackWarning(t));
    wc.on('media-started-playing', () => { clearWarningProbe(t); scheduleWarningProbe(t); });
  }
  wc.on('did-frame-finish-load', (_event, _main, processId, routingId) => {
    try {
      const frame = webFrameMain.fromId(processId, routingId);
      if (!frame) return;
      if (kind === 'player') frame.send('nova:player-fullscreen-state', active === id && immersive());
      if (kind === 'player' && frame.parent === wc.mainFrame &&
          wc.mainFrame.url.startsWith('https://delorean-bot.github.io/NOVA/vibix.html?') &&
          /^https:\/\/[a-z0-9-]+\.kinescopecdn\.net\/680661398\//.test(frame.url)) {
        const address = frame.url;
        fs.readFile(path.join(__dirname, 'vibix-controls.js'), 'utf8').then(script => {
          if (!wc.isDestroyed() && frame.url === address) return frame.executeJavaScript(script);
        }).catch(() => {});
      }
      const css = adblock.stylesheet(frame.url);
      if (css) frame.executeJavaScript(`(() => { let s = document.getElementById('kadr-adblock-style'); if (!s) { s = document.createElement('style'); s.id = 'kadr-adblock-style'; document.documentElement.appendChild(s); } s.textContent = ${JSON.stringify(css)}; })()`).catch(() => {});
    } catch {}
  });
  wc.on('page-title-updated', (_, value) => { if (kind !== 'player') t.title = value.slice(0, 100); notify(); });
  wc.on('did-fail-load', (_, code, description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3 || tabs.get(id) !== t || t.view !== view) return;
    if (kind === 'player' && active === id && _url === (t.hostUrl || t.targetUrl) &&
        [-7, -100, -101, -102, -105, -118].includes(code)) {
      // Only retry a failing navigation, never a paused or buffering video.
      t.failedProviders ??= new Set();
      const failed = t.provider;
      if (t.translation < 0) t.failedProviders.add(failed);
      const next = t.translation >= 0 ? failed : t.providers.findIndex((_, i) => !t.failedProviders.has(i));
      if (next >= 0) {
        const failedUrl = t.targetUrl;
        setImmediate(() => {
          if (tabs.get(id) !== t || t.view !== view || t.targetUrl !== failedUrl || t.provider !== failed || active !== id) return;
          switchPlayback(t, next, -1, false);
        });
        return;
      }
    }
    t.error = `Страница не загрузилась (${description}). Попробуйте другой плеер или обновите страницу.`;
    notify();
  });
  wc.on('render-process-gone', (_event, details) => {
    if (tabs.get(id) !== t || t.view !== view) return;
    clearWarningProbe(t);
    recordRendererExit(t, details);
    if (active === id && immersive()) exitFullscreen();
    t.playback = null;
    const reason = details.reason === 'oom' ? 'Плееру не хватило памяти.' : 'Процесс плеера завершился.';
    if (kind === 'player' && t.recoveryAttempts < 1) {
      t.recoveryAttempts++; t.recovering = true;
      t.error = `${reason} Восстанавливаем вкладку…`;
      // Reloading synchronously inside render-process-gone can crash Electron.
      t.recoveryTimer = setTimeout(() => rebuildRemote(t), 750);
    } else t.error = `${reason} Нажмите «Повторить» или выберите другой плеер.`;
    notify();
  });
  wc.on('will-navigate', (event, target) => { try { webUrl(target); } catch { event.preventDefault(); } });
  wc.on('will-redirect', (event, target) => { try { webUrl(target); } catch { event.preventDefault(); } });
  wc.setWindowOpenHandler(({ url: target }) => {
    // A link from a site remains an isolated site tab; player popups are not opened.
    if (adblock.shouldBlock(target, 'subFrame', wc.getURL())) { t.blocked++; return { action: 'deny' }; }
    if (kind !== 'player' && tabs.size < 10) {
      try { const valid = webUrl(target); setImmediate(() => remoteTab({ title: new URL(valid).hostname, url: valid })); } catch {}
    }
    return { action: 'deny' };
  });
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { event.preventDefault(); if(!input.isAutoRepeat)toggleFullscreen(); }
    if ((input.key === 'Escape' || input.code === 'Escape') && (win.isFullScreen() || t.htmlFullscreen)) { event.preventDefault(); exitFullscreen(); }
    if (kind === 'trailer' && (input.code === 'KeyF' || input.key.toLowerCase() === 'f') && !input.control && !input.alt && !input.meta && (win.isFullScreen() || t.htmlFullscreen)) { event.preventDefault(); exitFullscreen(); }
    if (input.control && input.key.toLowerCase() === 'l') { event.preventDefault(); win.webContents.focus(); win.webContents.send('kadr:focus-search'); }
  });
  if(kind==='player')bindPlayerFullscreenKey(wc,{toggle:toggleFullscreen,isCurrent:()=>active===id&&tabs.get(id)===t&&t.view===view});
}

function closeTab(id) {
  sleepTimer.cancel(tabs.get(id));
  if (active === id) discord.clear();
  const t = tabs.get(id);
  if (!t) return;
  autoNext.cancel(t);
  if (t.kind === 'player') void save().catch(()=>{});
  clearWarningProbe(t);
  clearTimeout(t.warningTimer);
  if (active === id) closeTrailerPreview();
  clearTimeout(t.recoveryTimer);
  if (active === id && immersive()) exitFullscreen();
  tabs.delete(id);
  if (active === id) active = null;
  win.contentView.removeChildView(t.view);
  if (!t.view.webContents.isDestroyed()) t.view.webContents.close();
  layout(); emit();
}

function closeTrailerPreview() {
  previewRevision++;
  for (const tab of tabs.values()) if (tab.preview) closeTab(tab.id);
}

function previewBounds(rect) {
  if (!rect || !['x', 'y', 'width', 'height'].every(key => Number.isFinite(rect[key]) && rect[key] >= 0 && rect[key] < 20000)) return null;
  return Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Math.round(rect[key])]));
}

function trustedSender(event) {
  return win && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && event.senderFrame.url.split('?')[0] === pathToFileURL(localPage).href;
}
function handle(name, fn) {
  ipcMain.handle(`kadr:${name}`, async (event, ...args) => {
    if (!trustedSender(event)) throw new Error('Недоступно для сайтов');
    try { return { ok: true, data: await fn(...args) }; }
    catch (e) { return { ok: false, error: uiText(e.message || 'Не удалось выполнить действие') }; }
  });
}

function confirmationCode(args) {
  for (const value of args) {
    const match = /^nova-kadr:\/\/auth\/confirmed(?:\?code=([a-zA-Z0-9_-]{20,160}))?$/.exec(value);
    if (match) return match[1] || '';
  }
  return null;
}
let pendingConfirmation = confirmationCode(process.argv);

function registerHandlers() {
  handle('discord-status', () => ({enabled: !!state.discordEnabled, status: discord.status()}));
  handle('discord-config', async enabled => {
    if (!currentAccount || typeof enabled !== 'boolean') throw new Error('Account required');
    state.discordEnabled = enabled;
    if (!enabled) discord.clear();
    await save();
    return {enabled, status: discord.status()};
  });
  handle('take-confirmation', () => {
    const code = pendingConfirmation;
    pendingConfirmation = null;
    return code;
  });
  handle('lan-sync-status', () => lanSync.status());
  handle('lan-sync-invite', host => lanSync.invite(host));
  handle('lan-sync-disconnect', () => lanSync.disconnect());
  handle('lan-sync-copy', text => {
    if (typeof text === 'string' && /^nova1:[0-9.]+:\d+:[\w-]{43}$/.test(text)) clipboard.writeText(text);
  });
  handle('menu-open', model => nativeMenus.open(model));
  handle('menu-update', model => nativeMenus.update(model));
  handle('menu-close', id => {if(typeof id==='string')nativeMenus.close(id,false)});
  handle('menu-focus', (id,edge) => {if(typeof id==='string'&&['first','last'].includes(edge))nativeMenus.focus(id,edge)});
  const posterStatus=createPosterStatus(async url=>{const response=await chromiumFetch(url,{signal:AbortSignal.timeout(6000)});if(!response.ok) throw Error("Poster check unavailable");return Buffer.from(await response.arrayBuffer())});
  handle('poster-status',posterStatus);
  handle('imdb-posters', async query => {
    if (typeof query !== 'string' || !/^[a-z0-9][^/\\\\\x00-\x1f]{0,199}$/.test(query)) return {};
    const url = 'https://v3.sg.media-imdb.com/suggestion/' + query[0] + '/' + encodeURIComponent(query) + '.json';
    const response = await chromiumFetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok) return {};
    return response.json();
  });
  handle('poster-title', async title => {
    if (typeof title !== 'string' || !title.trim() || title.length > 250) return [];
    return (await metadataRequest({ name:title, list:'1', page:'1' }, 1)).movies;
  });
  const upcoming = createUpcoming(async url => {
    const response = await chromiumFetch(url, { signal: AbortSignal.timeout(25000), headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'KadrDesktop/0.6.0 (film release calendar)' } });
    if (!response.ok) throw new Error(`Календарь премьер временно недоступен (${response.status})`);
    return response.text();
  }, {
    preferRest: true,
    read: async () => { try { return JSON.parse(await fs.readFile(path.join(app.getPath('userData'),'premieres.json'),'utf8')); } catch { try { return JSON.parse(await fs.readFile(path.join(__dirname,'premieres-seed.json'),'utf8')); } catch { return null; } } },
    write: value => fs.writeFile(path.join(app.getPath('userData'),'premieres.json'),JSON.stringify(value)).catch(()=>{})
  });
  handle('upcoming', upcoming);
  handle('account-library', (id, consent) => {
    activation = activation.catch(() => {}).then(() => activateLibrary(id, consent));
    return activation;
  });
  handle('state', () => snapshot());
  handle('update-notes', async version => {
    if (version !== app.getVersion() && version !== appUpdates?.state.version) return null;
    return readReleaseNotes(chromiumFetch, version).catch(() => null);
  });
  handle('update-status', () => appUpdates?.state ?? { phase: 'idle' });
  handle('check-update', background => {
    if (background === true) void appUpdates?.reconnect();
    else void appUpdates?.check();
  });
  handle('apply-update', async () => {
    await Promise.all([writeQueue, languageWrite, appearanceStore?.flush()]);
    await appUpdates?.apply();
  });
  handle('language', async value => {
    if (!['system', 'ru', 'en'].includes(value)) throw new Error('Неизвестный язык');
    const write = languageWrite.then(async () => {
      if (value !== languageMode) {
        const file = path.join(app.getPath('userData'), 'language.json');
        await fs.writeFile(file + '.tmp', JSON.stringify(value), 'utf8');
        await fs.rename(file + '.tmp', file);
        languageMode = value;
      }
      language = resolveLanguage(languageMode, app.getPreferredSystemLanguages());
      return language;
    });
    languageWrite = write.catch(() => {});
    return write;
  });
  handle('short-films', async minutes => {
    if (![30,60,90,120].includes(minutes)) return [];
    const blocked=await restrictions();
    const page=await vibixSnapshot({type:'films',page:1,minutes},blocked);
    return page ? vibixResult(page.items,null,blocked,1).movies : [];
  });
  handle('catalog', async (type, page) => {
    if (!['films', 'series'].includes(type) || !Number.isSafeInteger(page) || page < 1) throw new Error('Некорректная страница каталога');
    const [primary, extra] = await Promise.allSettled([
      page <= 34 ? catalog(type, page) : { movies: [], hasMore: false, total: 0 },
      vibixPage({ type, page: String(page) }),
    ]);
    const other = extra.status === 'fulfilled' ? extra.value : null;
    const { movies } = await combineCatalogs(primary, other);
    const original = primary.status === 'fulfilled' ? primary.value : null;
    return { movies, total: original?.total ?? movies.length, hasMore: Boolean(original?.hasMore || other?.nextPage) };
  });
  handle('prepare-voice', language => require('./voice-download.cjs').prepare(language,
    bytes => { if (win && !win.isDestroyed()) win.webContents.send('kadr:voice-download', bytes); }));
  handle('recognize-voice', require('./voice-service.cjs'));
  handle('search', searchCatalog);
  handle('episode-ended', async () => {
    const tab = tabs.get(active);
    if (tab?.kind !== 'player') return false;
    const facts = await videoFacts(tab.view.webContents).catch(() => null);
    if (!facts || tab.id !== active) return false;
    const item = state.history.find(movie => movie.id === tab.movie?.id);
    return seriesEpisodeEnded(item, facts);
  });
  handle('reject-credits',async input=>{
    const tab=tabs.get(active), offer=tab?.creditOffer;
    const item=state.history.find(m=>m.id===movieId(input));
    if(!offer || !item || item.id!==offer.edition.id)return;
    state.creditTimes=creditMemory.remember(state.creditTimes||[],offer.edition,offer.start,true);
    tab.creditOffer=null;tab.finishOffered=false;tab.creditContext=null;
    tab.offeredSeasons?.delete(offer.season);
    item.completed=offer.wasDone;
    await save();emit();
  });
  handle('mark-watched', async (input,done) => {
    const id=movieId(input);
    const item=state.history.find(m=>m.id===id);
    if(!item || typeof done!=='boolean')return;
    item.completed=done;
    await save(); emit();
  });
  handle('finish-series', async input => {
    const id = movieId(input);
    const tab = tabs.get(active);
    if (tab?.kind !== 'player' || tab.movie?.id !== id) throw new Error(uiText('Дождитесь окончания серии.'));
    const view = tab.view;
    const facts = await videoFacts(view.webContents).catch(() => null);
    const item = state.history.find(movie => movie.id === id);
    if (active !== tab.id || tab.view !== view || !seriesEpisodeEnded(item, facts)) throw new Error(uiText('Дождитесь окончания серии.'));
    item.completed = true;
    tab.finishOffered = true;
    await save(); emit();
  });
  const creditCache = new Map();
  handle('cast-credits', async input => {
    const id = movieId(input);
    if (creditCache.has(id)) return creditCache.get(id);
    const response = await chromiumFetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(castQuery(id))}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'NOVA (https://github.com/DeLorean-bot/NOVA)' },
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) return [];
    const result = castCredits(await response.json());
    if (creditCache.size >= 32) creditCache.delete(creditCache.keys().next().value);
    creditCache.set(id, result);
    return result;
  });
  handle('browse', sourceBrowse);
  handle('recommendations', async refresh => ({ ...await recommendationCandidates(refresh), seen: state.taste.seen }));
  const feedbackUndo=new Map();let feedbackSequence=0;
  const opinion=id=>state.taste.liked.some(m=>m.id===id)?'like':state.taste.disliked.some(m=>m.id===id)?'dislike':state.taste.hidden.some(m=>m.id===id)?'hide':'reset';
  const feedback=(movie,message,undoToken)=>{if(win&&!win.isDestroyed())win.webContents.send('kadr:feedback',{id:String(++feedbackSequence),movie,message,undoToken})};
  const rate = async (input, action) => {
    const movie = cleanMovie(input),previous=opinion(movie.id);rateMovie(state.taste,movie,action);const next=opinion(movie.id);
    await save();emit();
    const token=`${Date.now()}-${feedbackSequence+1}`;feedbackUndo.set(token,{movie,previous,next});while(feedbackUndo.size>20)feedbackUndo.delete(feedbackUndo.keys().next().value);
    feedback(movie,next==='like'?'Будем рекомендовать больше похожего':next==='dislike'?'Будем рекомендовать меньше похожего':next==='hide'?'Больше не появится в рекомендациях':'Оценка отменена',token);
  };
  handle('rate-movie', rate);
  handle('undo-feedback',async token=>{
    const entry=feedbackUndo.get(token);if(!entry)return;feedbackUndo.delete(token);if(opinion(entry.movie.id)!==entry.next)return;
    rateMovie(state.taste,entry.movie,'reset');if(entry.previous!=='reset')rateMovie(state.taste,entry.movie,entry.previous);await save();emit();feedback(entry.movie,'Оценка отменена');
  });
  handle('taste-genres', async (genres, blockedGenres) => {
    if (![genres,blockedGenres].every(a=>Array.isArray(a)&&a.length<=GENRES.length&&a.every(g=>GENRES.includes(g)))) throw new Error('Некорректный выбор жанров');
    state.taste = cleanTaste({...state.taste,genres,blockedGenres},cleanMovie); await save(); emit();
  });
  handle('recommendations-seen', async ids => {
    if(!Array.isArray(ids)||ids.length>25||!ids.every(id=>Number.isSafeInteger(id)&&id>0))return;
    const next=[...new Set([...state.taste.seen.filter(id=>!ids.includes(id)),...ids])].slice(-150);
    if(JSON.stringify(next)===JSON.stringify(state.taste.seen))return;
    state.taste.seen=next;await save();emit();
  });
  handle('details', async input => {
    const movie = cleanMovie(input);
    // Warm only the selected title. No video, history writes or tabs until Watch.
    if (movie.id < VIBIX_ID_BASE) void playersFor(movie.id).catch(() => {});
    let result;
    try { result = await resolveTitle(movie.id); }
    catch(error) {
      result=knownMovies.get(movie.id);
      if(!result && !movie.description && !movie.vibixId)throw error;
    }
    if (!result) return movie;
    return { ...movie, ...result, ...mergePosterArtwork(result, movie),
      cover: result.cover || movie.cover || knownMovies.get(movie.id)?.cover || '' };
  });
  handle('ratings', (imdbId, type) => ratingsFor(String(imdbId), type));
  handle('community-top', async () => {
    const ratings = await community.top();
    if (!ratings.length) return [];
    const blocked = await restrictions();
    const entries = await Promise.all(ratings.filter(({ id }) => !blocked.has(id)).map(async rating => {
      const movie = knownMovies.get(rating.id) || state.scores[rating.id]?.movie ||
        await resolveTitle(rating.id).catch(()=>null);
      return movie ? { movie, rating } : null;
    }));
    return entries.filter(Boolean);
  });
  handle('community-rating', id => community.rating(movieId(id)));
  handle('community-consent', async consent => {
    if (consent === true && gistCommunity && !gistCommunity.state.signedIn) {
      void gistCommunity.authorize(async () => {
        await community.setConsent(true);
        if (win && !win.isDestroyed()) win.webContents.send('kadr:community-sharing-enabled');
      });
      return false;
    }
    if (consent === false) gistCommunity?.cancel();
    await community.setConsent(consent);
    return consent === true;
  });
  handle('community-github-copy', async () => {
    const code = gistCommunity?.state.login?.code;
    if (!code) return false;
    await clipboard.writeText(code);
    return true;
  });
  handle('community-github-open', () => gistCommunity && shell.openExternal(activationPage));
  handle('community-github-cancel', () => gistCommunity?.cancel());
  handle('community-github-reconnect', () => { void gistCommunity?.authorize(() => community.flush()); });
  handle('community-dismiss-invitation', () => community.dismissInvitation());
  handle('community-reconnect', connectCommunity);
  handle('score-title', async (value, score) => {
    const supplied = value && typeof value === 'object' ? cleanMovie(value) : null;
    const id = supplied?.id ?? movieId(value);
    if (score === null) delete state.scores[id];
    else {
      if (!Number.isInteger(score) || score < 1 || score > 10) throw new Error('Оценка должна быть от 1 до 10');
      const movie = state.scores[id]?.movie || state.history.find(movie => movie.id === id && (movie.completed || movie.watchedSeconds > 0)) || supplied;
      if (!movie) throw new Error(uiText('Оценить можно после просмотра.'));
      state.scores[id] = { movie: cleanMovie(movie), value: score };
    }
    await save(); emit();
    void community.changed().catch(() => {});
  });
  handle('trailer-preview', async (input, rect) => {
    const owner = tabs.get(active);
    closeTrailerPreview();
    if (!input) return false;
    const bounds = previewBounds(rect);
    if (!bounds || owner?.kind !== 'player') return null;
    const revision = previewRevision;
    let movie = cleanMovie(input);
    const known = knownMovies.get(movie.id);
    if (known) movie = { ...movie, ...known };
    if (!movie.trailer) {
      movie = { ...movie, ...await resolveTitle(movie.id) };
    }
    if (revision !== previewRevision || owner.id !== active) return null;
    const destination = trailerDestination(movie);
    if (!destination.direct) throw new Error('У этого фильма нет встроенного трейлера.');
    await preparePlayerSession();
    if (revision !== previewRevision || owner.id !== active) return null;
    return remoteTab({ title: movie.title, url: destination.url, kind: 'trailer', movie, previewRect: bounds });
  });
  handle('trailer-preview-bounds', (id, rect) => {
    const tab = tabs.get(id);
    const bounds = previewBounds(rect);
    if (!tab?.preview || !bounds) return;
    tab.previewRect = bounds; layout();
  });
  handle('trailer', async input => {
    const id = movieId(typeof input==='object'?input?.id:input);
    let movie={...(typeof input==='object'?cleanMovie(input):knownMovies.get(id)||{id,title:`Фильм ${id}`,type:'film'})};
    // Metadata may already be available, so opening a trailer need not wait for another search.
    const known=knownMovies.get(id);if(known)movie={...movie,...known};
    if(!movie.trailer)movie={...movie,...await resolveTitle(id).catch(()=>null)};
    const destination=trailerDestination(movie);
    await preparePlayerSession();
    const existing = [...tabs.values()].find(t => t.kind === 'trailer');
    if (existing) closeTab(existing.id);
    if (tabs.size >= 10) throw new Error('Закройте одну из вкладок');
    return remoteTab({ title: `${destination.direct?'Трейлер':'Трейлеры'} · ${movie.title}`, url: destination.url, kind: 'trailer', movie, embedTrailer:destination.direct });
  });
  handle('open', async value => {
    const url = webUrl(value);
    await preparePlayerSession();
    const existing = [...tabs.values()].find(t => t.url === url);
    if (existing) { activate(existing.id); return existing.id; }
    if (tabs.size >= 10) throw new Error('Открыто 10 вкладок. Закройте одну из них.');
    return remoteTab({ title: new URL(url).hostname, url });
  });
  handle('home', () => { activate(null); });
  handle('tab', id => { if (!tabs.has(id)) throw new Error('Вкладка закрыта'); activate(id); });
  handle('close-tab', id => {
    const tab=tabs.get(id);
    if (tab?.kind==='player' && tab.movie?.id===state.lastPlayer) state.lastPlayer=null;
    closeTab(id);
  });
  handle('dismiss-preview',async id=>{
    if (id!==state.lastPlayer) return;
    state.lastPlayer=null;
    await save();emit();
  });
  handle('bounds', rect => {
    if (!rect || !['x', 'y', 'width', 'height'].every(k => Number.isFinite(rect[k]) && rect[k] >= 0 && rect[k] < 20000)) return;
    if (immersive()) { layout(); return; }
    // A late fullscreen ResizeObserver result must not replace the normal
    // rectangle after native fullscreen has already ended.
    // Full-width workspace starts below the permanent header.
    const next = normalViewBounds(rect);
    if (!next) return;
    viewRect = next; layout();
  });
  handle('scene-colors', async (id, provider, translation, previousTime) => {
    const tab = tabs.get(active);
    if (!tab || tab.kind !== 'player' || tab.id !== id || (tab.provider ?? 0) !== provider ||
        (tab.translation ?? -1) !== translation || concealed || immersive() ||
        !win.isVisible() || win.isMinimized() || tab.view.webContents.isDestroyed()) return null;
    const view = tab.view, url = tab.targetUrl;
    const sample = await sceneColors(tab.playback, previousTime).catch(() => null);
    if (tabs.get(active) !== tab || view !== tab.view || tab.targetUrl !== url || concealed || immersive()) return null;
    return sample;
  });
  handle('conceal', async value => {
    if(value)autoNext.cancel(tabs.get(active));
    if(value)nativeMenus?.close(null,false);
    const revision = ++concealRevision;
    let poster = null;
    const current = tabs.get(active);
    if (value === true && current && !concealed) { try { poster = (await current.view.webContents.capturePage()).toDataURL(); } catch {} }
    if (revision !== concealRevision) return null;
    const mini=value==='finale' && current?.kind==='player' && active===current.id
    if (mini || (miniOwner===active && !value)) animatePlayer(current)
    miniOwner = mini ? active : null
    concealed = Boolean(value);
    if (concealed) clearWarningProbe(tabs.get(active));
    else scheduleWarningProbe(tabs.get(active));
    layout(); syncEscapeShortcut();
    if (concealed && win && !win.isDestroyed()) win.webContents.focus();
    return poster;
  });
  handle('navigate', (action, address) => {
    if (typeof action === 'string' && /^sleep-(0|15|30|60)$/.test(action)) {
      if (address !== active) return;
      if (sleepTimer.set(tabs.get(active), Number(action.slice(6)), tab => {
        if (active === tab.id && tabs.get(active) === tab) closeTab(tab.id);
      })) emit();
      return;
    }
    if (action === 'external-url') return shell.openExternal(webUrl(address));
    const t = tabs.get(active); if (!t) return;
    const wc = t.view.webContents;
    if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    if (action === 'reload') {
      t.recoveryAttempts = 0;
      if (t.recovering || wc.isCrashed()) rebuildRemote(t);
      else { t.error = ''; wc.reload(); }
    }
    if (action === 'address') { t.error = ''; return wc.loadURL(webUrl(address)).catch(() => {}); }
    if (action === 'external') {
      const destination = t.kind === 'player' && t.hostUrl && t.movie
        ? `${SOURCE}/${t.movie.type}/${t.movie.id}/`
        : wc.getURL() || t.url;
      return shell.openExternal(webUrl(destination));
    }
  });
  handle('watch', async input => {
    let movie = cleanMovie(input);
    const known = knownMovies.get(movie.id);
    if (known) movie = { ...movie, ...known, ...mergePosterArtwork(known, movie), cover: known.cover || movie.cover, age: known.age || movie.age,
      contentWarnings: known.contentWarnings?.length ? known.contentWarnings : movie.contentWarnings };
    const primaryId = movie.id < VIBIX_ID_BASE;
    const needsInfo = !movie.genres.length || (!movie.poster || /^Кинопоиск · |^Фильм \d+$/.test(movie.title));
    const [primary, details] = await Promise.all([
      primaryId ? playersFor(movie.id).catch(() => []) : [],
      needsInfo ? resolveTitle(movie.id).catch(() => null) : null,
      preparePlayerSession(),
    ]);
    if (details) movie = {...movie,...details};
    const vibix = { key: 'vibix', ...vibixSource(movie.id, movie.imdbId, movie.vibixId, movie.type) };
    const providers = [...primary, vibix];
    const previous = [...tabs.values()].find(t => t.kind === 'player');
    if (previous) closeTab(previous.id);
    if (tabs.size >= 10) throw new Error('Открыто 10 вкладок. Закройте одну из них.');
    const old = state.history.find(m => m.id === movie.id);
    const choice = state.playbackChoices?.find(item => item.id === movie.id);
    const episode = !old?.completed && movie.type === 'series' && old?.resumeEpisode;
    const ordered = playbackChoice.orderSources(providers, choice, state.preferredProvider || 'Collaps',
      p => episode && librarySync.collapsEpisodeUrl(p.url, episode));
    const remembered = ordered.find(p => p.name === old?.resumeSource);
    if (remembered && !old.completed) ordered.unshift(...ordered.splice(ordered.indexOf(remembered),1));
    const first = ordered[0];
    let track = playbackChoice.preferredTrack(first, choice);
    let url = first.translations[track]?.url || first.url;
    if (episode) {
      const resumed = librarySync.collapsEpisodeUrl(url, episode, resumeTime(old));
      const base = librarySync.collapsEpisodeUrl(first.url, episode, resumeTime(old));
      if (!resumed && base) track = -1;
      url = resumed || base || url;
    }
    const id = remoteTab({ title: movie.title, url, kind: 'player', movie, providers: ordered, translation: track });
    if ((movie.type === 'film' || episode) && !old?.completed && old?.resumePosition > 5) {
      tabs.get(id).resume = { episode:episode || undefined, time: resumeTime(old), expires: Date.now() + 45000 };
    }
    state.lastPlayer = movie.id;
    state.history = [{ ...old, ...movie, resumeSource:first.name, watchedSeconds: old?.watchedSeconds || 0, openedAt: new Date().toISOString() }, ...state.history.filter(m => m.id !== movie.id)].slice(0, 80);
    emit();
    void save().catch(error => console.error('Could not save viewing history:', error.message));
    if (!testProfile && movie.type === 'series') checkReleases().catch(()=>{});
    return id;
  });
  handle('intro',async (id,action) => {
    const tab = tabs.get(active);
    if (!tab || tab.id !== id || action !== tab.introAction) return;
    const view = tab.view;
    const facts = await videoFacts(view.webContents);
    const key = introEpisode(tab,facts);
    if (!key || key !== tab.introEpisode || tabs.get(active) !== tab || view !== tab.view) return;
    const position = Math.round(facts.time);
    if (action === 'start' && position <= 600) { tab.markStart = position; tab.introAction = 'end'; }
    else if (action === 'end') {
      const start = tab.markStart;
      tab.markStart = undefined; tab.introAction = 'start';
      if (Number.isInteger(start) && position-start >= 12 && position-start <= 180) {
        state.intros ??= {};
        state.intros[key] = { start,end:position,duration:Math.round(facts.duration),auto:true };
        await save();
      }
    } else if (action === 'skip') {
      const segment = state.intros?.[key];
      if (segment && facts.time >= segment.start && await seekIntro(facts,segment.end)) {
        segment.auto = true; tab.skippedIntro = true; await save();
      }
    }
    emit();
  });
  handle('provider', (provider, translation) => {
    const t = tabs.get(active);
    if (!t || t.kind !== 'player' || !Number.isInteger(provider) || !t.providers[provider]) throw new Error('Плеер не найден');
    const p = t.providers[provider];
    if (!Number.isInteger(translation) || translation < -1 || translation >= p.translations.length) throw new Error('Озвучка не найдена');
    if (provider !== t.provider && translation === -1) {
      translation = playbackChoice.preferredTrack(p, state.playbackChoices?.find(c => c.id === t.movie?.id));
    }
    switchPlayback(t, provider, translation, true);
  });
  handle('lists', async lists => {
    if (!Array.isArray(lists) || lists.length > 30) throw new Error('Можно создать до 30 списков');
    const favorites = new Set(state.favorites.map(m=>m.id));
    const names = new Set();
    state.lists = lists.map(({name,ids})=>{
      if (typeof name !== 'string' || !name.trim() || name.length > 40 || names.has(name.trim().toLowerCase()) || !Array.isArray(ids) || ids.length > 500) throw new Error('Укажите уникальное название списка');
      names.add(name.trim().toLowerCase());
      return {name:name.trim(),ids:[...new Set(ids.filter(id=>favorites.has(id)))]};
    });
    await save(); emit();
  });
  handle('favorite', async input => {
    const movie = cleanMovie(input);
    if (state.favorites.some(m => m.id === movie.id)) state.favorites = state.favorites.filter(m => m.id !== movie.id);
    else { if (state.favorites.length >= 500) throw new Error('В коллекции уже 500 фильмов'); state.favorites.unshift(movie); }
    if (!state.favorites.some(m=>m.id===movie.id)) for (const list of state.lists || []) list.ids = list.ids.filter(id=>id!==movie.id);
    await save(); emit(); if (!testProfile) checkReleases().catch(()=>{}); feedback(movie,state.favorites.some(m=>m.id===movie.id)?'Добавлено в коллекцию':'Убрано из коллекции');
  });
  handle('add-site', async (name, value) => {
    const url = webUrl(value);
    if (state.sites.length >= 20) throw new Error('Можно сохранить до 20 сайтов');
    if (state.sites.some(s => s.url === url)) throw new Error('Этот сайт уже добавлен');
    state.sites.push({ id: `site-${Date.now()}`, name: String(name || '').trim().slice(0, 50) || new URL(url).hostname, url });
    await save(); emit();
  });
  handle('remove-site', async id => { state.sites = state.sites.filter(s => s.id !== id); await save(); emit(); });
  handle('clear-history', async () => { state.history = []; await save(); emit(); });
  handle('follow-release', async input => {
    const movie = cleanMovie(input);
    if (state.releases.some(m => m.id === movie.id)) return;
    if (state.releases.length >= 50) throw new Error('В ожидании уже 50 названий');
    state.releases.unshift({ ...movie, addedAt: new Date().toISOString(), available: null, unread: false });
    await save(); emit(); feedback(movie,'Сообщим, когда появится плеер');checkReleases().catch(() => {});
  });
  handle('unfollow-release', async id => { const key=movieId(id),movie=state.releases.find(m=>m.id===key);state.releases = state.releases.filter(m => m.id !== key); await save(); emit();if(movie)feedback(movie,'Больше не отслеживаем'); });
  handle('check-releases', async () => { await checkReleases(true); return snapshot(); });
  handle('dismiss-release-notices', async ids => { state.activity = dismissReleaseNotices(state.activity || [], ids); state.releases = dismissReleaseNotices(state.releases, ids); await save(); emit(); });
  handle('read-releases', async id => {
    const key = id === undefined ? undefined : movieId(id);
    let changed = false;
    for (const item of [...state.releases,...(state.activity || [])]) {
      if (item.unread && (key === undefined || key === item.id)) {
        item.unread = false;
        changed = true;
      }
    }
    if (changed) { await save(); emit(); }
  });
  handle('profile', async patch => {
    const previous = state.profile;
    state.profile = patchProfile(previous, patch, nativeImage.createFromDataURL);
    try { await save(); } catch (error) { state.profile = previous; throw error; }
    emit();
  });
  handle('theme', async theme => {
    if (!['light', 'dark'].includes(theme)) throw new Error('Неизвестная тема');
    await appearanceStore.set('theme', theme);
  });
  handle('motion', async enabled => {
    if (typeof enabled !== 'boolean') throw new Error('Некорректное состояние анимаций');
    await appearanceStore.set('motion', enabled);
  });
  handle('glass-background', async enabled => {
    if (typeof enabled !== 'boolean') throw new Error('Некорректная настройка фона');
    await appearanceStore.set('glassBackground', enabled);
  });
  handle('auto-next',async enabled=>{
    if(typeof enabled!=='boolean')return;
    state.autoNext=enabled;
    if(!enabled)autoNext.cancel(tabs.get(active));
    await save();emit();
  });
  handle('sidebar', async (collapsed = !state.sidebarCollapsed) => {
    if (typeof collapsed !== 'boolean') throw new Error('Некорректный режим панели');
    state.sidebarCollapsed = collapsed; await save(); emit();
  });
  handle('window', action => {
    if (action === 'minimize') win.minimize();
    if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
    if (action === 'close') win.close();
    if (action === 'fullscreen') toggleFullscreen();
  });
}

function preparePlayerSession() {
  if (playerSessionReady) return playerSessionReady;
  const filtersDir = path.join(app.getPath('userData'), 'filters');
  playerSessionReady = adblock.initialize(filtersDir).then(() => {
    const playerSession = session.fromPartition('persist:kadr-sites');
    playerSession.setUserAgent(app.userAgentFallback);
    playerSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const tab = [...tabs.values()].find(t => t.view.webContents.id === details.webContentsId);
      if (!tab) { callback({ cancel: false }); return; }
      const documentUrl = details.frame?.url || details.referrer || tab.view.webContents.getURL() || tab.url;
      const blocked = adblock.shouldBlock(details.url, details.resourceType, documentUrl);
      callback({ cancel: blocked });
      if (blocked) tab.blocked++;
    });
    playerSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen'));
    playerSession.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
    playerSession.on('will-download', event => event.preventDefault());
    adblock.update(filtersDir).catch(() => {});
  }).catch(error => {
    playerSessionReady = undefined;
    throw error;
  });
  return playerSessionReady;
}

async function createWindow() {
  if (process.platform === 'win32') app.setAppUserModelId('local.kadr.desktop');

  await fs.mkdir(app.getPath('userData'), { recursive: true });
  appearanceStore = createAppearanceStore(app.getPath('userData'), (appearance, key) => {
    Object.assign(state, appearance);
    if (key !== 'theme' || !win || win.isDestroyed()) return;
    const light = appearance.theme === 'light';
    const color = light ? '#ffffff' : '#0b0b0d';
    win.setBackgroundColor(color);
    if (process.platform !== 'win32') win.setTitleBarOverlay({ color, symbolColor: light ? '#252623' : '#f3f1ed', height: 32 });
  });
  const communityOrigin = process.env.NOVA_COMMUNITY_URL || require('../package.json').novaCommunityUrl;
  if (!communityOrigin && gistConfig.clientId && safeStorage.isEncryptionAvailable()) {
    const credentialPath = path.join(app.getPath('userData'), 'community-github');
    gistCommunity = createGistCommunity({ ...gistConfig, fetch: chromiumFetch, publish: emit, storage: {
      read: async () => {
        try { return JSON.parse(safeStorage.decryptString(await fs.readFile(credentialPath))); }
        catch { return null; }
      },
      write: async credentials => {
        await fs.writeFile(credentialPath + '.tmp', safeStorage.encryptString(JSON.stringify(credentials)));
        await fs.rename(credentialPath + '.tmp', credentialPath);
      },
    } });
  }
  const communityFile = path.join(app.getPath('userData'), gistCommunity ? 'community-gist.json' : 'community.json');
  community = createCommunity({ origin: gistCommunity ? 'https://gist.github.com' : communityOrigin,
    scores: () => state.scores, fetch: gistCommunity?.request || chromiumFetch, publish: emit, storage: {
      read: async () => { try { return JSON.parse(await fs.readFile(communityFile, 'utf8')); } catch { return null; } },
      write: async value => {
        await fs.writeFile(communityFile + '.tmp', JSON.stringify(value), 'utf8');
        await fs.rename(communityFile + '.tmp', communityFile);
      },
    },
  });
  const [appearance] = await Promise.all([
    appearanceStore.load(state),
    gistCommunity?.load(),
    Promise.allSettled([
      fs.readFile(path.join(app.getPath('userData'), 'language.json'), 'utf8').then(raw => {
        const saved = JSON.parse(raw);
        if (saved === 'ru' || saved === 'en') languageMode = saved;
      }),
      community.load(),
      fs.readFile(path.join(app.getPath('userData'), 'restrictions.json'), 'utf8').then(raw => {
        const cache = JSON.parse(raw);
        if (Array.isArray(cache.ids) && Number.isFinite(cache.at)) {
          blacklist = new Set(cache.ids);
          blacklistTime = cache.at;
        }
      }),
    ]),
  ]);
  Object.assign(state, appearance);
  language = resolveLanguage(languageMode, app.getPreferredSystemLanguages());
  const browserUserAgent = app.userAgentFallback.replace(/\s(?:Electron|Кадр|Kadr|kadr-desktop|NOVA)\/[^\s]+/gi, '');
  // Cross-origin iframe JS uses app.userAgentFallback even when the parent
  // webContents and HTTP session override their UA. Alloha signs its movie
  // request using navigator.userAgent, so these must match in every frame.
  app.userAgentFallback = browserUserAgent;
  session.defaultSession.setUserAgent(browserUserAgent);
  // Keep isolated Playwright windows off the user's main display.
  const testDisplay=testProfile && (screen.getAllDisplays().find(d=>d.id!==screen.getPrimaryDisplay().id) || screen.getPrimaryDisplay());
  const testPosition=testDisplay?{x:testDisplay.workArea.x+Math.max(0,Math.floor((testDisplay.workArea.width-1440)/2)),y:testDisplay.workArea.y+Math.max(0,Math.floor((testDisplay.workArea.height-940)/2))}:{};
  win = new BrowserWindow({
    icon: windowIcon(),
    title: previewWindow ? 'NOVA Preview' : 'NOVA', width: 1440, height: 940, minWidth: 980, minHeight: 680,...testPosition,
    backgroundColor: state.theme === 'light' ? '#ffffff' : '#0b0b0d', roundedCorners: true, show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform !== 'win32' && { color: state.theme === 'light' ? '#ffffff' : '#0b0b0d', symbolColor: state.theme === 'light' ? '#252623' : '#f3f1ed', height: 32 },
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, disableHtmlFullscreenWindowResize: true, additionalArguments: [`--kadr-language=${language}`, `--kadr-language-mode=${languageMode}`, `--kadr-theme=${state.theme}`, `--kadr-motion=${state.motion ? 'on' : 'off'}`, `--kadr-glass-background=${state.glassBackground ? 'on' : 'off'}`, `--kadr-sidebar=${state.sidebarCollapsed ? 'compact' : 'full'}`] },
  });
  if (process.platform === 'win32') {
    const window = win;
    let currentIcon = windowIcon();
    const syncIcon = () => {
      const nextIcon = windowIcon();
      if (window.isDestroyed() || nextIcon === currentIcon) return;
      window.setIcon(nextIcon);
      currentIcon = nextIcon;
    };
    nativeTheme.on('updated', syncIcon);
    window.once('closed', () => nativeTheme.removeListener('updated', syncIcon));
  }
  if (previewWindow) win.on('page-title-updated', event => event.preventDefault());
  nativeMenus=createNativeMenus({BrowserWindow,ipcMain,parent:win,getState:()=>state,getView:()=>concealed?null:tabs.get(active)?.view,onCommand:command=>{if(command==='fullscreen')toggleFullscreen();else win.webContents.send('kadr:focus-search')}});
  playbackWarning = createPlaybackWarning({ BrowserWindow, parent: win, context: playbackWarningContext });
  Menu.setApplicationMenu(null);
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { event.preventDefault(); if(!input.isAutoRepeat)toggleFullscreen(); }
    if(input.type==='keyDown'&&input.key==='Escape'&&nativeMenus?.isOpen()){event.preventDefault();nativeMenus.close(null,true);return}
    if (input.type === 'keyDown' && (input.key === 'Escape' || input.code === 'Escape') && win.isFullScreen() && !concealed) { event.preventDefault(); exitFullscreen(); }
  });
  win.on('resize', layout);
  win.on('maximize', emit);
  win.on('unmaximize', emit);
  win.on('focus', syncEscapeShortcut);
  win.on('blur', syncEscapeShortcut);
  win.on('enter-full-screen', () => { syncEscapeShortcut(); layout(); syncPlayerFullscreenControl(); emit(); });
  win.on('leave-full-screen', () => { syncEscapeShortcut(); syncPlayerFullscreenControl(); if (!fullscreenExit && (fullscreenWanted || tabs.get(active)?.htmlFullscreen)) exitFullscreen(); else { layout(); emit(); } });
  win.on('closed', () => { nativeMenus?.dispose(); playbackWarning?.dispose(); clearWarningProbe(); globalShortcut.unregister('Escape'); globalShortcut.unregister('F11'); for (const t of tabs.values()) if (!t.view.webContents.isDestroyed()) t.view.webContents.close(); tabs.clear(); win = null; });
  if (testProfile) win.showInactive();
  else win.show();
  const loading = win.loadFile(localPage);
  if (!testProfile) {
    const installed = process.platform === 'win32' && app.isPackaged &&
      existsSync(path.join(path.dirname(process.execPath), 'Uninstall NOVA.exe'));
    // Keep a small local history of updater events without URLs or user data.
    let lastPhase = ''
    const updateLog = path.join(app.getPath('userData'), 'update-events.log')
    let logQueue = Promise.resolve()
    finishUpdateLog = () => { recordUpdate("exit-" + appUpdates.state.phase, appUpdates.state.version); return logQueue }
    function recordUpdate(phase, version = '') {
      if (phase === lastPhase) return
      lastPhase = phase
      const line = [new Date().toISOString(), app.getVersion(), phase, version].join(' ')
      logQueue = logQueue.then(async () => {
        const old = await fs.readFile(updateLog, 'utf8').catch(() => '')
        await fs.writeFile(updateLog, [...old.split('\n').filter(Boolean).slice(-49),line].join('\n')+'\n')
      }).catch(() => {})
    }
    recordUpdate(installed ? 'startup' : 'portable')
    appUpdates = createAppUpdates({
      updater: installed ? require('electron-updater').autoUpdater : null,
      lookup: () => checkForUpdate(chromiumFetch, app.getVersion()),
      isOnline: () => net.isOnline(),
      openExternal: url => shell.openExternal(url),
      publish: status => { recordUpdate(status.phase, status.version); if (win && !win.isDestroyed()) win.webContents.send('kadr:update-status', status); },
      announce: announceUpdate,
    });
    appUpdates.start();
  }
  await loading;
  if (!testProfile && !community.state.configured) {
    communityTimer = setInterval(connectCommunity, 10 * 60 * 1000);
    communityTimer.unref();
    connectCommunity();
  }
  playbackTimer = setInterval(()=>{
    const tab=tabs.get(active);
    if(tab?.kind==='player' && (!tab.probedAt || Date.now()-tab.probedAt>= (tab.closeToCredits && !concealed ? 350 : tab.scanTail && !concealed ? 1750 : 3750))) void pollPlayback();
  },500);
  playbackTimer.unref();
  releasesTimer = setInterval(() => checkReleases().catch(() => {}), 30 * 60 * 1000); releasesTimer.unref();
  checkReleases().catch(() => {});
}

function announceUpdate(status) {
  desktopUpdateNotice?.close();
  desktopUpdateNotice = undefined;
  if (!win || win.isDestroyed() || !Notification.isSupported()) return;
  const ready = status.phase === 'ready';
  desktopUpdateNotice = new Notification({
    title: uiText(ready ? 'NOVA {0} готова к установке' : 'Доступна версия {0}', status.version),
    body: uiText(ready ? 'Обновление установится автоматически при выходе из NOVA.'
      : status.phase === 'downloading' ? 'Скачиваем обновление в фоне.' : 'Откройте NOVA, чтобы перейти к релизу.'),
    icon: iconFile(),
    silent: true,
  });
  desktopUpdateNotice.on('click', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    if (immersive()) exitFullscreen();
    win.show();
    win.focus();
    win.webContents.send('kadr:show-updates');
  });
  desktopUpdateNotice.show();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, args) => {
    const code = confirmationCode(args);
    if (code !== null) pendingConfirmation = code;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (code !== null) win.webContents.send('kadr:confirmation');
  });
  app.whenReady().then(async () => {
    if (app.isPackaged && !testProfile) app.setAsDefaultProtocolClient('nova-kadr');
    registerHandlers();
    await createWindow();
  });
  let exiting = false, updateTray, cancelWait
  function endUpdateWait() {
    cancelWait?.()
    updateTray?.destroy()
    updateTray = null
  }
  app.on('window-all-closed', async () => {
    if (exiting) return
    exiting = true
    const cancelled = new Promise(resolve => { cancelWait = resolve })
    try {
      await appUpdates?.finishDownload(percent => {
        if (!updateTray) {
          try {
            updateTray = new Tray(windowIcon())
            updateTray.setContextMenu(Menu.buildFromTemplate([{
              label: language === 'en' ? 'Exit now' : 'Выйти сейчас', click: () => cancelWait()
            }]))
          } catch { cancelWait(); return }
        }
        const text = language === 'en' ? 'Downloading update' : 'Загрузка обновления'
        updateTray.setToolTip('NOVA · ' + text + (percent == null ? '' : ' ' + percent + '%'))
      }, cancelled)
    } finally {
      endUpdateWait()
      app.quit()
    }
  })
  app.on('before-quit', () => { exiting = true; endUpdateWait() })
  app.on('before-quit', event => { discord.clear(); clearInterval(playbackTimer); clearInterval(releasesTimer); clearInterval(communityTimer); appUpdates?.dispose(); lanSync?.stop(); community?.close(); gistCommunity?.cancel(); if (writeQueue) { event.preventDefault(); const pending = save(); writeQueue = null; Promise.allSettled([pending, languageWrite, appearanceStore?.flush(), finishUpdateLog?.()]).then(() => app.quit()); } });
}
