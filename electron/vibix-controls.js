// Runs in the embedded player only. Expose a fixed set of playback actions and plain labels.
// Do not forward DOM nodes, iframe URLs, media addresses or native capabilities.
(() => {
  const host = 'https://delorean-bot.github.io';
  if (parent === window || location.ancestorOrigins?.[0] !== host ||
      !/^https:\/\/[a-z0-9-]+\.kinescopecdn\.net$/.test(location.origin) ||
      !location.pathname.startsWith('/680661398/')) return;
  const video = () => document.querySelector('video');
  const playlist = n => [...document.querySelectorAll('#player-container_playlist' + n + ' [me]:not([me^="head_"])')];
  const label = el => el.textContent.trim().slice(0,100);
  const selected = el => /-active-(pl|menu)/.test(el.className);
  const options = els => els.map(el => ({label:label(el), active:selected(el)}));
  const qualityNodes = () => [...document.querySelectorAll('#player-container_settings pjsdiv')]
    .filter(el => !el.childElementCount && /^(?:auto|авто|(?:\d{3,4}p(?:24|25|30|50|60|120)?|[248][kк]|uhd|qhd|(?:2560|3840|4096)[x×]?(?:1440|2160))(?:\s*(?:[248][kк]|hdr10?\+?|hdr|uhd|qhd|full\s*hd|hd|sd|60fps))*)$/i.test(label(el)));
  const captions = v => [...(v?.textTracks || [])].filter(t => ['subtitles','captions'].includes(t.kind));
  let last, requested = false, timer;
  function update() {
    if (!requested) return;
    const v = video();
    const episodes = playlist(1);
    const multi = playlist(2);
    const header = document.querySelector('#player-container_playlist2 [me^="head_"]');
    const browsing = header && multi.find(el => label(el) === label(header));
    const isShow = multi.length || episodes.some(el => /^(?:серия|episode)\s*\d/i.test(label(el)));
    const tracks = captions(v);
    const state = {
      browsingSeason:browsing && label(browsing),
      seasons:options(multi), episodes:isShow ? options(episodes) : [],
      audio:options(isShow || playlist(6).length ? playlist(6) : episodes),
      quality:qualityNodes().map(el => ({label:label(el),active:selected(el.parentElement)})),
      captions:tracks.map((t,i) => ({label:t.label || t.language || String(i+1),active:t.mode==='showing'})),
      rate:v?.playbackRate, volume:v?.muted ? 0 : v?.volume
    };
    const episodeNumber = Number(/^(?:серия|episode)\s*(\d+)/i.exec(state.episodes.find(item => item.active)?.label || '')?.[1]);
    const seasonNumber = Number(/^(?:сезон|season)\s*(\d+)/i.exec(state.seasons.find(item => item.active)?.label || '')?.[1]);
    const episode = episodeNumber > 0 && (seasonNumber > 0 || !state.seasons.length)
      ? { season: seasonNumber || 1, episode: episodeNumber } : undefined;
    const lastNumber = items => Math.max(...items.map(item => Number(item.label.match(/\d+/)?.[0])));
    state.seasonFinale = Boolean(episode && (!state.browsingSeason || state.browsingSeason === state.seasons.find(item => item.active)?.label) &&
      episode.episode === lastNumber(state.episodes));
    state.finalEpisode = state.seasonFinale && (!multi.length || episode.season === lastNumber(state.seasons));
    window.__novaVibixPlayback = {
      finalEpisode: state.finalEpisode, seasonFinale: state.seasonFinale,
      episode, voice: state.audio.find(item => item.active)?.label, quality: state.quality.find(item => item.active)?.label || (v?.videoHeight ? v.videoHeight + 'p' : undefined),
    };
    const next = JSON.stringify(state);
    if (last !== next) {
      last = next;
      parent.postMessage({type:'nova:options',state},host);
    }
  }
  function schedule() {
    // Bound latency during continuous volume/playback events, without rescanning per event.
    if (!requested || timer !== undefined) return;
    timer = setTimeout(() => { timer = undefined; update(); }, 64);
  }
  addEventListener('message', e => {
    if (e.source !== parent || e.origin !== host || e.data?.type !== 'nova:control') return;
    const {action, value, expected} = e.data;
    const v = video();
    if (action === 'read') {
      if (!requested) {
        const style = document.createElement('style');
        style.textContent = '#player-container_playlist1,#player-container_playlist2,#player-container_playlist6 {visibility:hidden!important;pointer-events:none!important}';
        document.head.append(style);
      }
      requested = true;
      last = null;
    } else if (action === 'qualities') {
      if (!qualityNodes().length) {
        const item = [...document.querySelectorAll('#player-container_settings [fid]')].find(el => /^(Quality|Качество)/i.test(label(el)));
        item?.click();
      }
    } else if (action === 'volume' && v && Number.isFinite(value) && value >= 0 && value <= 1) {
      v.muted = value === 0;
      v.volume = value;
    } else if (action === 'rate' && v && [0.5,0.75,1,1.25,1.5,1.75,2].includes(value)) {
      v.playbackRate = value;
    } else if (action === 'captions' && Number.isInteger(value)) {
      const tracks = captions(v);
      if (value >= -1 && value < tracks.length) tracks.forEach((t,i) => t.mode = i === value ? 'showing' : 'disabled');
    } else if (action === 'size' && v && [80,100,125,150].includes(value)) {
      let style = document.getElementById('nova-caption-size');
      if (!style) { style = document.createElement('style'); style.id='nova-caption-size'; document.head.append(style); }
      style.textContent = 'video::cue {font-size:' + value + '%}';
    } else if (Number.isInteger(value) && value >= 0) {
      let items;
      if (action === 'seasons') items = playlist(2);
      if (action === 'episodes') items = playlist(1);
      if (action === 'audio') items = playlist(6).length ? playlist(6) : playlist(1);
      if (action === 'quality') items = qualityNodes();
      const item = items?.[value];
      if (item && label(item) === expected) (item.closest('[f2id]') || item).click();
    }
    if (action === 'seasons' || action === 'episodes' || action === 'read') {
      clearTimeout(timer);
      timer = undefined;
      // Allow the provider's click handlers to finish, then check again for asynchronous changes.
      setTimeout(update, 0);
    }
    schedule();
  });
  for (const event of ['loadedmetadata','ratechange','volumechange','playing','click']) document.addEventListener(event,schedule,true);
})();
