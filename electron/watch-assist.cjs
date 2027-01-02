function resumeTime(movie, now=Date.now()) {
  const time=movie?.resumePosition || 0
  const last=Date.parse(movie?.lastWatchedAt)
  return time>20 && now-last>=48*3600000 && !movie.completed ? time-15 : time
}
function newEpisode(tab,key) {
  if (key===tab.lastEpisodeKey) return
  tab.lastEpisodeKey=key
  tab.episodeCount=(tab.episodeCount||0)+1
}
module.exports={resumeTime,newEpisode}
