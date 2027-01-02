const {collapsEpisodeUrl}=require('./library-sync.cjs')
const {videoFacts,playlistNext}=require('./playback.cjs')
const WORLD=584
function keyOf(facts){
  const e=facts?.episode
  return e && Number.isSafeInteger(e.season) && e.season>0 && Number.isSafeInteger(e.episode) && e.episode>0
    ? e.season+':'+e.episode : null
}
function eligible(facts){
  return keyOf(facts) && !facts.finalEpisode && !facts.seasonFinale && !facts.seeking &&
    (!facts.paused || facts.ended) && facts.duration>600 && facts.time>=facts.duration*.7
}
function show(number,seconds,en,motion,confirm){
  window.cancelNovaNext?.()
  return new Promise(resolve=>{
    const host=document.createElement('div')
    host.dataset.novaNext='true'
    host.style.cssText='all:initial;position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483647;max-width:92vw'
    const root=host.attachShadow({mode:'closed'})
    const box=document.createElement('div')
    box.style.cssText='display:flex;align-items:center;border-radius:24px;background:rgba(18,21,28,.48);backdrop-filter:blur(24px) saturate(140%);box-shadow:0 3px 12px #0003,inset 0 0 0 1px #ffffff1c;text-shadow:0 1px 3px #0005;overflow:hidden'
    root.append(box)
    function button(label){
      const node=document.createElement('button')
      node.type='button'
      node.style.cssText='display:flex;align-items:center;justify-content:center;gap:7px;height:38px;border:0;cursor:pointer;padding:0 11px;white-space:nowrap;color:#fafafa;font:600 13px system-ui;background:transparent;outline-offset:-3px;transition:background-color .14s'
      node.setAttribute('aria-label',label)
      node.onmouseenter=()=>node.style.background='#ffffff1c'
      node.onmouseleave=()=>node.style.background='transparent'
      box.append(node)
      return node
    }
    const label=confirm?(en?'Still watching?':'Смотрите дальше?'):(en?'Episode ':'Серия ')+number
    const play=button((en?'Play now · ':'Смотреть сейчас · ')+label)
    play.title=en?'Play now':'Смотреть сейчас'
    const dial=document.createElement('span')
    dial.style.cssText='position:relative;display:grid;place-items:center;width:22px;height:22px'
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 22 22')
    svg.style.cssText='position:absolute;inset:0;transform:rotate(-90deg)'
    function circle(color){
      const c=document.createElementNS(svg.namespaceURI,'circle')
      for(const [key,value] of Object.entries({cx:11,cy:11,r:10,fill:'none',stroke:color,'stroke-width':1.7,'stroke-linecap':'round'}))c.setAttribute(key,value)
      svg.append(c)
      return c
    }
    circle('#ffffff35')
    const arc=circle('#91baff')
    const count=document.createElement('span')
    count.style.cssText='font:600 11px system-ui;font-variant-numeric:tabular-nums'
    dial.append(svg,count)
    const arrow=document.createElement('span')
    arrow.style.cssText='width:0;height:0;border-block:5px solid transparent;border-left:8px solid currentColor'
    if(confirm)play.append(label,arrow)
    else play.append(dial,label,arrow)
    const divider=document.createElement('span')
    divider.style.cssText='height:16px;width:1px;background:#ffffff30'
    box.append(divider)
    const cancel=button(en?'Cancel autoplay':'Отменить переход')
    cancel.title=cancel.getAttribute('aria-label')
    cancel.style.cssText+=';width:36px;padding:0 3px 0 0;color:#e9ebef'
    const cross=document.createElement('span')
    cross.style.cssText='width:13px;height:13px;display:grid;place-items:center'
    for(const angle of [-45,45]){
      const bar=document.createElement('span')
      bar.style.cssText='grid-area:1/1;width:13px;height:1.6px;border-radius:2px;background:currentColor;transform:rotate('+angle+'deg)'
      cross.append(bar)
    }
    cancel.append(cross)
    // Keep the corner clear when the transport bar is visible. Don't move
    // a button out from under the pointer while the user is clicking it.
    const bars='#controls,.vjs-control-bar,.plyr__controls,.jw-controlbar,.shaka-bottom-controls,.media-control-layer,.player-controls,[data-player-controls],[data-controls-bar]'
    function position(){
      if(host.matches(':hover,:focus-within'))return
      let offset=12
      for(const bar of document.querySelectorAll(bars)){
        const rect=bar.getBoundingClientRect()
        if(rect.width<innerWidth*.4 || rect.height<8 || rect.height>innerHeight*.4 ||
           rect.bottom<innerHeight-56 || rect.right<innerWidth-170)continue
        if(!bar.checkVisibility({opacityProperty:true,visibilityProperty:true}) || getComputedStyle(bar).pointerEvents==='none')continue
        offset=Math.max(offset,Math.ceil(innerHeight-rect.top)+10)
      }
      host.style.bottom='max('+offset+'px,env(safe-area-inset-bottom))'
    }
    let timer,layoutTimer
    const finish=choice=>{
      clearInterval(layoutTimer)
      clearInterval(timer);host.remove();delete window.cancelNovaNext;resolve(choice)
    }
    window.cancelNovaNext=()=>finish(false)
    play.onclick=()=>finish('now')
    cancel.onclick=window.cancelNovaNext
    host.onkeydown=e=>{if(e.key==='Escape')finish(false)}
    for(const type of ['click','dblclick','pointerdown'])box.addEventListener(type,e=>e.stopPropagation())
    ;(document.fullscreenElement||document.documentElement).append(host)
    position()
    layoutTimer=setInterval(position,200)
    if(motion && !matchMedia('(prefers-reduced-motion: reduce)').matches)host.style.transition='bottom .16s ease-out'
    if(motion && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      box.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:210,easing:'ease-out'})
    if(confirm)return
    if(motion && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      arc.style.strokeDasharray='62.832'
      arc.animate([{strokeDashoffset:'0'},{strokeDashoffset:'62.832'}],{duration:seconds*1000,fill:'forwards'})
    }
    count.textContent=seconds
    timer=setInterval(()=>{
      if(!host.isConnected || document.hidden)return finish(false)
      if(--seconds<=0)return finish('auto')
      count.textContent=seconds
    },1000)
  })
}
function cancel(tab){
  const pending=tab?.nextOffer
  if(!pending)return
  tab.nextOffer=null
  if(!pending.wc.isDestroyed())void pending.wc.executeJavaScriptInIsolatedWorld(WORLD,[{code:'window.cancelNovaNext?.()'}]).catch(()=>{})
}
function valid(p,f){
  return eligible(f) && keyOf(f)===p.key && f.time>=p.time-0.5 &&
    f.time-p.time<=(Date.now()-p.at)/1000*2.5+2 && Math.abs(f.duration-p.duration)<2
}
async function offer(tab,facts,current,en,motion,load){
  const key=keyOf(facts)
  if(!eligible(facts)||tab.nextOffer||tab.nextDismissed===key||!current())return
  const wc=tab.view.webContents
  const p=tab.nextOffer={wc,key,time:facts.time,duration:facts.duration,at:Date.now()}
  const live=()=>tab.nextOffer===p && !wc.isDestroyed() && current()
  try{
    const {episode,season}=facts.episode
    const next={season,episode:episode+1}
    const confirmed=tab.seasonInfo?.available?.has(season+':'+next.episode)===true
    const link=confirmed && collapsEpisodeUrl(tab.targetUrl,next)
    if(!link && !await playlistNext(facts,false,confirmed))return
    if(!live())return
    tab.nextDismissed=key
    const seconds=3
    const code='('+show.toString()+')('+[next.episode,seconds,!!en,!!motion,tab.episodeCount>=3].join(',')+')'
    const choice=await wc.executeJavaScriptInIsolatedWorld(WORLD,[{code}])
    if(!choice||!live())return
    const latest=await videoFacts(wc)
    if(!live()||!valid(p,latest)||choice==='auto' && !latest.ended && latest.time<=p.time)return
    if(choice==='now')tab.episodeCount=0
    if(link){
      tab.resume=undefined
      tab.targetUrl=link
      tab.playback=null
      tab.probedAt=0
      load(tab)
    }else await playlistNext(latest,true,confirmed)
  }finally{
    if(tab.nextOffer===p)tab.nextOffer=null
  }
}
module.exports={offer,cancel,eligible,valid,keyOf}
