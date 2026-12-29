// Only an immediate child of the NOVA player can report progress.
(() => {
  const app = 'https://appassets.androidplatform.net'
  if (parent === window || parent !== top || location.protocol !== 'https:' ||
      location.ancestorOrigins?.[0] !== app) return
  let last = 0
  function sample(event) {
    const video = event.target
    if (!(video instanceof HTMLVideoElement) || !video.videoWidth || video.seeking ||
        !Number.isFinite(video.duration) || video.duration <= 600 ||
        (video.paused && !video.ended) || video.clientWidth < 120) return
    const now = performance.now()
    if (!video.ended && now-last < 2000) return
    last = now
    const match = (video.getAttribute('aria-label') || video.title || document.title)
      .match(/(?:s|сезон)\s*(\d{1,4})[\s.,:–-]*(?:e|серия)\s*(\d{1,4})(?!\d)/i)
    const episode = match ? {season:Number(match[1]),episode:Number(match[2])} : undefined
    parent.postMessage({type:'nova:video-progress', time:video.currentTime,
      duration:video.duration, episode, quality:video.videoHeight+'p'}, app)
  }
  document.addEventListener('timeupdate', sample, true)
  document.addEventListener('ended', sample, true)
})()
