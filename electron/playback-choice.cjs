// Keep only labels, never temporary video URLs or provider-specific indices.
function normalize(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().slice(0, 150) : '';
}

function remember(choices, id, provider, translation) {
  const track = provider.translations[translation];
  const entry = { id, provider: normalize(provider.name), voice: normalize(track?.name), quality: normalize(track?.quality) };
  // Keep the selected label for display while comparison uses normalized keys.
  if (entry.voice && entry.voice !== track.name) entry.voiceLabel = track.name.trim().slice(0, 150);
  if (entry.quality && entry.quality !== track.quality) entry.qualityLabel = track.quality.trim().slice(0, 150);
  return [entry, ...choices.filter(item => item?.id !== id)].slice(0, 100);
}

function quality(track) {
  const label = normalize(track.quality);
  if (/4[kк]|uhd|2160/.test(label)) return 2160;
  if (/2[kк]|qhd/.test(label)) return 1440;
  return Number(label.match(/2160|1440|1080|720|576|480|360/)?.[0] || 0);
}

function preferredTrack(provider, choice) {
  if (!choice?.voice) return -1;
  let best = -1;
  for (const [i, track] of provider.translations.entries()) {
    if (normalize(track.name) !== choice.voice) continue;
    if (choice.quality && normalize(track.quality) === choice.quality) return i;
    if (best < 0 || quality(track) > quality(provider.translations[best])) best = i;
  }
  return best;
}

function orderSources(providers, choice, fallback, supportsEpisode) {
  const rank = provider => {
    const resume = supportsEpisode?.(provider) ? 16 : 0;
    const preferred = choice?.provider && normalize(provider.name) === choice.provider ? 8 : 0;
    const voice = preferredTrack(provider, choice) >= 0 ? 4 : 0;
    const previous = fallback && normalize(provider.name) === normalize(fallback) ? 2 : 0;
    const resolution = Math.max(0, ...provider.translations.map(quality)) / 4320;
    return resume + preferred + voice + previous + resolution;
  };
  return providers.map(provider => ({ provider, rank: rank(provider) }))
    .sort((a,b) => b.rank - a.rank).map(item => item.provider);
}

module.exports = { remember, preferredTrack, orderSources };
