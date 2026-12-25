(() => {
  const url = new URL(decodeURIComponent(location.hash.slice(1)))
  const video = document.querySelector('video')
  const menu = document.querySelector('select')
  const error = document.querySelector('section')
  const english = location.search === '?en'
  const auto = english ? 'Auto' : 'Авто'
  if (english) {
    menu.setAttribute('aria-label','Quality')
    error.querySelector('p').textContent = 'Stream unavailable'
    error.querySelector('button').textContent = 'Retry'
  }
  let hls, idle
  function wake() {
    clearTimeout(idle)
    document.body.classList.remove('idle')
    idle = setTimeout(() => {
      if (!video.paused) document.body.classList.add('idle')
    }, 3000)
  }
  for (const event of ['pointermove','pointerdown','keydown']) document.addEventListener(event,wake)
  video.onpause = video.onplaying = wake

  function update() {
    if (!hls || !menu.options.length) return
    const resolution = video.videoHeight ? video.videoHeight + 'p' : ''
    menu.options[0].text = menu.disabled ? (resolution || auto) : [auto,resolution].filter(Boolean).join(' · ')
  }
  function populate() {
    const levels = hls.levels.map((level,index) => ({level,index}))
    levels.sort((a,b) => b.level.height-a.level.height || b.level.bitrate-a.level.bitrate)
    menu.replaceChildren(new Option(auto,'-1'))
    menu.disabled = levels.length < 2
    for (const {level,index} of levels) {
      const rate = Math.round(level.frameRate)
      const size = level.height ? level.height+'p'+(rate>=48 ? rate : '') : ''
      const speed = level.bitrate ? (level.bitrate/1e6).toFixed(2)+(english?' Mbps':' Мбит/с') : ''
      menu.add(new Option([size,speed].filter(Boolean).join(' · ') || '#'+(index+1),String(index)))
    }
    menu.value = String(hls.autoLevelEnabled ? -1 : hls.manualLevel)
    menu.hidden = false
    update()
    wake()
  }
  menu.onchange = () => {
    hls.nextLevel = Number(menu.value)
    menu.blur()
    wake()
  }
  video.onresize = update
  function fail() {
    hls?.destroy()
    hls = undefined
    menu.hidden = true
    error.hidden = false
  }
  function start() {
    if (url.protocol !== 'https:' || url.username || url.password || !window.Hls?.isSupported()) return fail()
    error.hidden = true
    hls = new Hls({enableWorker:false})
    hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail()})
    hls.on(Hls.Events.MANIFEST_PARSED,()=>{
      populate()
      video.play().catch(()=>{})
    })
    hls.on(Hls.Events.LEVELS_UPDATED,populate)
    hls.loadSource(url.href)
    hls.attachMedia(video)
  }
  error.querySelector('button').onclick = start
  window.addEventListener('pagehide',()=>{clearTimeout(idle);hls?.destroy()},{once:true})
  start()
})()
