// Read video facts in every frame, including cross-origin provider iframes.
// Read only time and structured media cues, without fetching the stream.
const { episodeCoordinates } = require('./library-sync.cjs');

function episodeLabel(value) {
  if (typeof value !== 'string' || value.length > 180) return;
  const patterns = [
    /(?:^|[^a-z0-9])s(\d{1,3})\s*e(\d{1,4})(?!\d)/i,
    /(?:сезон|season)\s*(\d{1,3})[\s.,:·—-]+(?:серия|episode)\s*(\d{1,4})(?!\d)/i,
    /(\d{1,3})\s*сезон[\s.,:·—-]+(\d{1,4})\s*серия/i
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return episodeCoordinates({season:Number(match[1]),episode:Number(match[2])});
  }
}
const targets = new WeakMap();
const VIDEO_PROBE = `(() => {
const probe = window.__novaVideoProbe ??= { ids: new WeakMap(), next: 0, document: performance.timeOrigin };
return [...document.querySelectorAll('video')].map(v => ({
  id: probe.ids.get(v) ?? (probe.ids.set(v, ++probe.next), probe.next), document: probe.document, source: v.currentSrc,
  label: (v.getAttribute('aria-label') || v.title || navigator.mediaSession?.metadata?.title || '').slice(0,181),
  episode: window.__novaPlaylistEpisode, vibix: window.__novaVibixPlayback,
  width: v.videoWidth, height: v.videoHeight, time: v.currentTime,
  duration: Number.isFinite(v.duration) ? v.duration : null,
  paused: v.paused, ended: v.ended, seeking: v.seeking, played: v.played.length > 0,
  ready: v.readyState, error: v.error?.code || null,
  cues: [...v.textTracks].filter(track => track.kind === 'metadata').flatMap(track => {
    if (track.mode === 'disabled') track.mode = 'hidden';
    return [...(track.activeCues || [])].filter(cue => cue.startTime <= v.currentTime && v.currentTime < cue.endTime).map(cue => {
      const content = cue.text || cue.value?.data;
      return typeof content === 'string' && content.length <= 4000 ? content : '';
    });
  }).filter(Boolean).slice(0, 8),
  frames: v.getVideoPlaybackQuality?.().totalVideoFrames || 0,
  dropped: v.getVideoPlaybackQuality?.().droppedVideoFrames || 0
})); })()`;
async function videoFacts(wc) {
  if (wc.isDestroyed()) return null;
  const frames = wc.mainFrame.framesInSubtree;
  const results = await Promise.allSettled(frames.map(frame =>
    Promise.race([frame.executeJavaScript(VIDEO_PROBE), new Promise(resolve => { const timer = setTimeout(() => resolve([]), 1500); timer.unref(); })])));
  const videos = results.flatMap((r, index) => r.status === 'fulfilled' && Array.isArray(r.value)
    ? r.value.map(video => ({ ...video, frame: frames[index] })) : []);
  // Prefer a feature-length stream over a preroll. An unknown duration is
  // observable, but must not count as a watched film for recommendations.
  const video = videos.sort((a, b) => Number(b.duration > 600) - Number(a.duration > 600) || b.width * b.height - a.width * a.height)[0];
  if (!video) return null;
  const { cues, frame, id, document, episode, source, vibix, label, ...data } = video;
  const fromVibix = wc.mainFrame.url?.startsWith('https://delorean-bot.github.io/NOVA/vibix.html?') &&
    /^https:\/\/[a-z0-9-]+\.kinescopecdn\.net\/680661398\//.test(frame.url || '');
  const displayLabel = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';
  const facts = { ...data, episode: episodeCoordinates(episode) || (fromVibix && episodeCoordinates(vibix?.episode)) || episodeCue(cues) || episodeLabel(label),
    finalEpisode: finalEpisodeCue(cues) || (fromVibix && vibix?.finalEpisode === true) };
  if (fromVibix) {
    facts.voice = displayLabel(vibix?.voice);
    facts.quality = displayLabel(vibix?.quality);
  }
  targets.set(facts, { frame, id, document, source });
  return facts;
}

// Reuse the video selected by the playback probe. Only a small, local colour
// sample leaves the provider frame. Never capture the desktop or player UI.
async function sceneColors(facts, previousTime) {
  const target = targets.get(facts);
  if (!target || !facts.width || facts.ended || facts.error || facts.ready < 2) return null;
  const {frame,id,document:origin} = target;
  if (!Number.isSafeInteger(id) || !Number.isFinite(origin)) return null;
  const result = await frame.executeJavaScript(`(() => {
    const probe = window.__novaVideoProbe;
    if (probe?.document !== ${origin}) return null;
    const v = [...document.querySelectorAll('video')].find(el => probe.ids.get(el) === ${id});
    if (!v || v.mediaKeys || v.readyState < 2 || v.ended || v.seeking || !v.videoWidth) return null;
    const time = v.currentTime;
    if (time === ${Number.isFinite(previousTime) ? previousTime : -1}) return {time};
    const canvas = probe.lightCanvas ??= document.createElement('canvas');
    if (canvas.width !== 32 || canvas.height !== 18) {canvas.width = 32; canvas.height = 18}
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    if (!ctx) return null;
    try {
      ctx.drawImage(v,0,0,32,18);
      return {time, pixels:Array.from(ctx.getImageData(0,0,32,18).data)};
    } catch {
      probe.lightCanvas = null;
      return null;
    }
  })()`);
  if (!Number.isFinite(result?.time)) return null;
  if (result.time === previousTime) return {time:previousTime};
  if (!Array.isArray(result.pixels) || result.pixels.length !== 32*18*4) return null;
  return {time:result.time,pixels:result.pixels};
}

function episodeCue(cues) {
  for (const cue of cues) {
    try { const episode = episodeCoordinates(JSON.parse(cue)?.episode); if (episode) return episode; } catch {}
  }
}
function sameEpisode(first, second) {
  return first?.season === second?.season && first?.episode === second?.episode;
}
async function restorePosition(facts, resume) {
  const target = targets.get(facts);
  if (!target || !Number.isFinite(resume.time) || facts.played || facts.time > 2 || facts.seeking ||
    !sameEpisode(resume.episode, facts.episode) || resume.time >= facts.duration - 5) return;
  const { frame, id, document, source } = target;
  return frame.executeJavaScript(`(() => {
    const probe = window.__novaVideoProbe;
    if (probe?.document !== ${document}) return false;
    const video = [...window.document.querySelectorAll('video')].find(v => probe.ids.get(v) === ${id});
    const time = ${resume.time};
    if (!video || video.currentSrc !== ${JSON.stringify(source)} || video.played.length || video.seeking || video.currentTime > 2 || time >= video.duration - 5) return false;
    if (![...Array(video.seekable.length).keys()].some(i => video.seekable.start(i) <= time && video.seekable.end(i) >= time)) return false;
    video.currentTime = time;
    return true;
  })()`);
}
async function seekIntro(facts,end) {
  const target = targets.get(facts);
  if (!target || !Number.isInteger(end) || end <= facts.time || end > facts.duration - 5) return false;
  const {frame,id,document,source} = target;
  return frame.executeJavaScript(`(() => {
    const probe = window.__novaVideoProbe;
    if (probe?.document !== ${document}) return false;
    const video = [...window.document.querySelectorAll('video')].find(v => probe.ids.get(v) === ${id});
    if (!video || video.currentSrc !== ${JSON.stringify(source)} || video.seeking || video.currentTime >= ${end}) return false;
    if (![...Array(video.seekable.length).keys()].some(i=>video.seekable.start(i)<=${end} && video.seekable.end(i)>=${end})) return false;
    video.currentTime = ${end};
    return true;
  })()`);
}
function finalEpisodeCue(cues) {
  return cues.some(cue => {
    if (typeof cue !== 'string' || cue.length > 4000) return false;
    try { return JSON.parse(cue)?.episode?.final === true; }
    catch { return false; }
  });
}
function playedDelta(previous, current, elapsed) {
  if (!previous || !current || current.seeking || previous.seeking || (current.paused && !current.ended) || current.duration <= 600 || !current.width || current.ready < 2 || !sameEpisode(previous.episode, current.episode)) return 0;
  const previousTarget = targets.get(previous), currentTarget = targets.get(current);
  if (previousTarget && currentTarget && (previousTarget.frame !== currentTarget.frame || previousTarget.document !== currentTarget.document ||
    previousTarget.id !== currentTarget.id || previousTarget.source !== currentTarget.source)) return 0;
  const delta = current.time - previous.time;
  // Seeking, switching provider/episode and buffering never add fake hours.
  return delta > 0 && delta <= elapsed * 2.5 + 1 ? Math.min(delta, elapsed) : 0;
}
function watchProgress(item, previous, current, elapsed, now = Date.now()) {
  const delta = playedDelta(previous, current, elapsed);
  if (!delta) return item;
  const progress = { watchedSeconds: (item.watchedSeconds || 0) + delta, lastWatchedAt: new Date(now).toISOString() };
  if (item.type !== 'film') {
    const episode = episodeCoordinates(current.episode);
    return { ...item, ...progress, completed: item.completed === true,
      ...(episode && { resumeEpisode: episode, resumePosition: current.time, watchedDuration: current.duration }) };
  }
  const duration = current.duration;
  const ranges = [...(item.watchedRanges || []), [Math.max(0, previous.time), Math.min(duration, current.time)]]
    .filter(r => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[0] >= 0 && r[1] > r[0] && r[1] <= duration + 2)
    .sort((a,b) => a[0] - b[0]);
  const merged = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1] + .1) last[1] = Math.max(last[1],range[1]);
    else merged.push([...range]);
  }
  // Replaying one scene never creates fake completion. Seeking does not add coverage.
  const coverage = merged.reduce((seconds,[start,end]) => seconds + end-start,0);
  return { ...item, ...progress, resumePosition: current.time, watchedRanges: merged.slice(-300),
    watchedDuration: duration, completed: item.completed === true || coverage >= duration * .85 };
}
function reachedFinale(item, facts, delta) {
  if (!item || !facts || facts.duration <= 600 || facts.seeking) return false;
  const nearEnd = delta > 0 && facts.time >= facts.duration - 5;
  if (!facts.ended && !nearEnd) return false;
  if (item.type === 'film') return item.completed === true;
  return facts.finalEpisode === true && item.watchedSeconds >= 120;
}
function seriesEpisodeEnded(item, facts) {
  return item?.type === 'series' && facts?.ended === true && facts.duration > 600 && item.watchedSeconds >= 120;
}

module.exports = { sceneColors, episodeLabel, reachedFinale, seekIntro, VIDEO_PROBE, videoFacts, restorePosition, playedDelta, watchProgress, finalEpisodeCue, seriesEpisodeEnded };
