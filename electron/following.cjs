// Per-profile baselines. Failed requests never advance a baseline.
function candidates(state, now) {
  const manual = new Set(state.releases.map(item => item.id))
  const items = new Map([...state.favorites,...state.history].map(item => [item.id,item]))
  return [...items.values()].filter(m => {
    if (m.type !== 'series' && (manual.has(m.id) || m.openedAt)) return false
    const prev = state.following?.[m.id]
    return !(prev?.available && m.type === 'film') && (!prev || now - prev.at >= 6*3600000)
  }).sort((a,b) => (state.following?.[a.id]?.at || 0) - (state.following?.[b.id]?.at || 0))
}
function update(state, movie, next, now) {
  const prev = state.following?.[movie.id]
  const series = movie.type === 'series'
  const newer = series ? next.number > (prev?.number ?? Infinity) : prev?.available === false && next.available
  state.following ??= {}
  state.following[movie.id] = { ...(series && prev?.number > next.number ? prev : next), at:now }
  if (!newer) return
  const date = new Date(now).toISOString()
  const notice = { ...movie, addedAt:date, availableAt:date, available:true, unread:true,
    noticeText:series ? 'Вышла серия ' + next.season + '×' + next.episode + ' · TVmaze' : 'Фильм доступен' }
  state.activity = [notice,...(state.activity || []).filter(n=>n.id !== movie.id)].slice(0,50)
  return notice
}
async function latestEpisode(imdb, json) {
  if (!/^tt[0-9]{7,10}$/.test(imdb)) return
  const show = await json('https://api.tvmaze.com/lookup/shows?imdb=' + imdb)
  if (!Number.isSafeInteger(show.id)) return
  const episodes = await json('https://api.tvmaze.com/shows/' + show.id + '/episodes')
  const last = episodes.filter(e => e.number > 0 && e.season > 0 && Date.parse(e.airstamp) <= Date.now())
    .sort((a,b)=> b.season-a.season || b.number-a.number)[0]
  return last ? {number:last.season*100000+last.number,season:last.season,episode:last.number} : {number:0}
}
module.exports = { candidates, update, latestEpisode }
