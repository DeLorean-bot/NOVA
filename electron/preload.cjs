const { contextBridge, ipcRenderer } = require('electron');
const invoke = async (channel, ...args) => {
  const result = await ipcRenderer.invoke(`kadr:${channel}`, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.data;
};
contextBridge.exposeInMainWorld('kadr', {
  onConfirmation: listener => {
    const read = async () => {
      const code = await invoke('take-confirmation');
      if (code !== null) listener(code);
    };
    ipcRenderer.on('kadr:confirmation', read);
    void read();
    return () => ipcRenderer.removeListener('kadr:confirmation', read);
  },
  onMenuAction: listener => {
    const action = (_, id, value) => listener(id, value);
    ipcRenderer.on('kadr:menu-action', action);
    return () => ipcRenderer.removeListener('kadr:menu-action', action);
  },
  openMenu: model => invoke('menu-open', model),
  updateMenu: model => invoke('menu-update', model),
  closeMenu: id => invoke('menu-close', id),
  focusMenu: (id, edge) => invoke('menu-focus', id, edge),
  initialTheme: process.argv.includes('--kadr-theme=dark') ? 'dark' : 'light',
  initialLanguage: process.argv.includes('--kadr-language=en') ? 'en' : 'ru',
  initialLanguageMode: process.argv.includes('--kadr-language-mode=system') ? 'system' : process.argv.includes('--kadr-language=en') ? 'en' : 'ru',
  initialMotion: !process.argv.includes('--kadr-motion=off'),
  initialGlassBackground: !process.argv.includes('--kadr-glass-background=off'),
  initialSidebarCollapsed: process.argv.includes('--kadr-sidebar=compact'),
  accountLibrary: (id, consent) => invoke('account-library', id, consent),
  state: () => invoke('state'),
  lanSyncStatus: () => invoke('lan-sync-status'),
  lanSyncInvite: host => invoke('lan-sync-invite', host),
  lanSyncDisconnect: () => invoke('lan-sync-disconnect'),
  lanSyncCopy: text => invoke('lan-sync-copy', text),
  updateNotes: version => invoke('update-notes', version),
  updateStatus: () => invoke('update-status'),
  checkUpdate: background => invoke('check-update', background),
  applyUpdate: () => invoke('apply-update'),
  onUpdateStatus: listener => {
    const status = (_, value) => listener(value);
    ipcRenderer.on('kadr:update-status', status);
    return () => ipcRenderer.removeListener('kadr:update-status', status);
  },
  onShowUpdates: listener => {
    const show = () => listener();
    ipcRenderer.on('kadr:show-updates', show);
    return () => ipcRenderer.removeListener('kadr:show-updates', show);
  },
  shortFilms: minutes => invoke('short-films', minutes),
  catalog: (type, page) => invoke('catalog', type, page),
  prepareVoice: language => invoke('prepare-voice',language),
  onVoiceDownload: callback => {
    const notify = (_, bytes) => callback(bytes);
    ipcRenderer.on('kadr:voice-download', notify);
    return () => ipcRenderer.removeListener('kadr:voice-download', notify);
  },
  recognizeVoice: (samples, language) => invoke('recognize-voice', samples, language),
  search: (query, page = 1, requestId) => invoke('search', query, page, requestId),
  onSearchPhase: listener => {
    const progress = (_, requestId, phase, partial) => listener(requestId, phase, partial);
    ipcRenderer.on('kadr:search-phase', progress);
    return () => ipcRenderer.removeListener('kadr:search-phase', progress);
  },
  browse: (type, page = 1, options) => invoke('browse', type, page, options),
  episodeEnded: () => invoke('episode-ended'),
  castCredits: id => invoke('cast-credits', id),
  rejectCredits:id=>invoke('reject-credits',id),
  markWatched: (id,done) => invoke('mark-watched',id,done),
  finishSeries: id => invoke('finish-series', id),
  onWatchFinished: listener => {
    const finished = (_, movie, season, final, rated, detected) => listener(movie, season, final, rated, detected);
    ipcRenderer.on('kadr:watch-finished', finished);
    return () => ipcRenderer.removeListener('kadr:watch-finished', finished);
  },
  recommendations: (refresh = false) => invoke('recommendations', refresh),
  rateMovie: (movie, action) => invoke('rate-movie', movie, action),
  undoFeedback: token => invoke('undo-feedback', token),
  imdbPosters: query => invoke('imdb-posters',query),
  posterTitle: title => invoke('poster-title',title),
  posterStatus: (id,size) => invoke('poster-status',id,size),
  onFeedback: listener => {const fn=(_,notice)=>listener(notice);ipcRenderer.on('kadr:feedback',fn);return()=>ipcRenderer.removeListener('kadr:feedback',fn)},
  tasteGenres: (genres, blocked) => invoke('taste-genres', genres, blocked),
  recommendationsSeen: ids => invoke('recommendations-seen', ids),
  upcoming: () => invoke('upcoming'),
  details: movie => invoke('details', movie),
  ratings: (imdbId, type) => invoke('ratings', imdbId, type),
  trailer: id => invoke('trailer', id),
  trailerPreview: (movie, rect) => invoke('trailer-preview', movie, rect),
  trailerPreviewBounds: (id, rect) => invoke('trailer-preview-bounds', id, rect),
  scoreTitle: (movieId, score) => invoke('score-title', movieId, score),
  communityTop: () => invoke('community-top'),
  communityRating: id => invoke('community-rating', id),
  setCommunityConsent: value => invoke('community-consent', value),
  copyCommunityGithubCode: () => invoke('community-github-copy'),
  openCommunityGithub: () => invoke('community-github-open'),
  cancelCommunityGithub: () => invoke('community-github-cancel'),
  reconnectCommunityGithub: () => invoke('community-github-reconnect'),
  onCommunitySharingEnabled: listener => {
    const enabled = () => listener();
    ipcRenderer.on('kadr:community-sharing-enabled', enabled);
    return () => ipcRenderer.removeListener('kadr:community-sharing-enabled', enabled);
  },
  dismissCommunityInvitation: () => invoke('community-dismiss-invitation'),
  reconnectCommunity: () => invoke('community-reconnect'),
  open: url => invoke('open', url),
  home: () => invoke('home'),
  tab: id => invoke('tab', id),
  closeTab: id => invoke('close-tab', id),
  bounds: rect => invoke('bounds', rect),
  conceal: value => invoke('conceal', value),
  navigate: (action, address) => invoke('navigate', action, address),
  watch: movie => invoke('watch', movie),
  intro: (id,action) => invoke('intro',id,action),
  provider: (index, translation) => invoke('provider', index, translation),
  dismissPreview: id => invoke('dismiss-preview',id),
  discordStatus: () => invoke('discord-status'),
  discordConfig: enabled => invoke('discord-config',enabled),
  lists: lists => invoke('lists',lists),
  onShowNotice: listener => { const fn = (_,movie) => listener(movie); ipcRenderer.on('kadr:show-notice',fn); return () => ipcRenderer.removeListener('kadr:show-notice',fn); },
  favorite: movie => invoke('favorite', movie),
  addSite: (name, url) => invoke('add-site', name, url),
  removeSite: id => invoke('remove-site', id),
  clearHistory: () => invoke('clear-history'),
  followRelease: movie => invoke('follow-release', movie),
  unfollowRelease: id => invoke('unfollow-release', id),
  checkReleases: () => invoke('check-releases'),
  readReleases: id => invoke('read-releases', id),
  dismissReleaseNotices: ids => invoke('dismiss-release-notices', ids),
  updateProfile: patch => invoke('profile', patch),
  theme: mode => invoke('theme', mode),
  language: value => invoke('language', value),
  autoNext: enabled=>invoke('auto-next',enabled),
  motion: enabled => invoke('motion', enabled),
  glassBackground: enabled => invoke('glass-background', enabled),
  sidebar: collapsed => invoke('sidebar', collapsed),
  window: action => invoke('window', action),
  sceneColors: (id, provider, translation, previousTime) => invoke('scene-colors',id,provider,translation,previousTime),
  onTab: listener => {
    const fn = (_, tab) => listener(tab);
    ipcRenderer.on('kadr:tab', fn);
    return () => ipcRenderer.removeListener('kadr:tab', fn);
  },
  onState: listener => { const fn = (_, state) => listener(state); ipcRenderer.on('kadr:state', fn); return () => ipcRenderer.removeListener('kadr:state', fn); },
  onFocusSearch: listener => { const fn = () => listener(); ipcRenderer.on('kadr:focus-search', fn); return () => ipcRenderer.removeListener('kadr:focus-search', fn); },
  onShowReleases: listener => { const fn = () => listener(); ipcRenderer.on('kadr:show-releases', fn); return () => ipcRenderer.removeListener('kadr:show-releases', fn); },
});
