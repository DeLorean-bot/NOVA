const {createConnection} = require('node:net')
const {randomUUID} = require('node:crypto')
const logo = 'https://raw.githubusercontent.com/DeLorean-bot/NOVA/main/build/icon-dark.png'
const validId = id => typeof id === 'string' && /^[1-9]\d{16,19}$/.test(id)

function artwork(value) {
  try {
    const url = new URL(value)
    // Do not pass session parameters, file URLs or embedded credentials to Discord.
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        !/^(?:[a-z0-9-]+\.)*(?:yandex\.net|kinopoisk\.ru|tmdb\.org|media-amazon\.com|vibix\.org)$/i.test(url.hostname)) return
    return url.href
  } catch {}
}

function durationLabel(seconds) {
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const two = value => String(value).padStart(2,'0')
  return (hours ? hours + ':' : '') + two(Math.floor(total / 60) % 60) + ':' + two(total % 60)
}

function presence(movie, episode, elapsed, paused, now) {
  const title = Array.from(movie.title || 'NOVA').slice(0,120).join('')
  const series = movie.type === 'series'
  const subtitle = series && episode ? 'Сезон ' + episode.season + ' · Серия ' + episode.episode :
    [series ? 'Сериал' : 'Фильм',movie.year].filter(Boolean).join(' · ')
  const poster = artwork(movie.poster) || artwork(movie.cover)
  return {
    type: 3, details: title.length < 2 ? title + ' · NOVA' : title,
    state: paused ? subtitle + ' · Пауза ' + durationLabel(elapsed) : subtitle,
    ...(paused ? {} : {timestamps:{start:Math.floor(now / 1000 - elapsed)}}),
    assets: {large_image: poster || logo, large_text:title,
      ...(poster ? {small_image:logo,small_text:'NOVA'} : {})},
    buttons: [
      {label:'Скачать NOVA',url:'https://delorean-bot.github.io/NOVA/#start'},
      {label:'Поддержать проект',url:'https://github.com/DeLorean-bot/NOVA/blob/main/docs/support.md#%D0%BF%D0%BE%D0%B4%D0%B4%D0%B5%D1%80%D0%B6%D0%B0%D1%82%D1%8C-nova'}
    ]
  }
}

function frame(op,data) {
  const body = Buffer.from(JSON.stringify(data))
  const header = Buffer.alloc(8)
  header.writeUInt32LE(op)
  header.writeUInt32LE(body.length,4)
  return Buffer.concat([header,body])
}

// One local pipe while a title is visible. No bot tokens, OAuth or background polling.
function createPresence() {
  let socket, desired, appId, ready=false, timer, retryAfter=0, sent='', sentAt=0
  let session='', elapsed=0, status='idle', lastSample=0, lastEpisode
  function disconnect(next='idle') {
    clearTimeout(timer)
    if (socket && ready && !socket.destroyed) {
      socket.end(frame(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity:null},nonce:randomUUID()}))
      const closing=socket
      closing.setTimeout(1200,()=>closing.destroy())
    } else socket?.destroy()
    socket=undefined
    ready=false
    sent=''
    sentAt=0
    status=next
  }
  function clear() {
    desired=undefined
    session=''
    lastEpisode=undefined
    elapsed=0
    lastSample=0
    retryAfter=0
    disconnect()
  }
  function flush() {
    if (!ready || !desired || !socket || socket.destroyed || sent===desired.key || Date.now()-sentAt<3200) return
    sent=desired.key
    sentAt=Date.now()
    socket.write(frame(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity:desired.data},nonce:randomUUID()}))
  }
  function connect(index=0) {
    if (!desired || !validId(appId) || process.platform!=='win32') return
    if (index>9) {status='offline';retryAfter=Date.now()+30000;return}
    status='connecting'
    const pipe=createConnection('\\\\?\\pipe\\discord-ipc-'+index)
    socket=pipe
    let bytes=Buffer.alloc(0)
    timer=setTimeout(()=>pipe.destroy(),4000)
    timer.unref()
    pipe.on('error',()=>pipe.destroy())
    pipe.on('close',()=>{
      if(socket!==pipe)return
      clearTimeout(timer)
      socket=undefined
      if(!ready) return connect(index+1)
      ready=false
      status='offline'
      sent=''
      retryAfter=Date.now()+15000
    })
    pipe.on('connect',()=>pipe.write(frame(0,{v:1,client_id:appId})))
    pipe.on('data',chunk=>{
      if(socket!==pipe)return
      bytes=Buffer.concat([bytes,chunk])
      while(bytes.length>=8) {
        const op=bytes.readUInt32LE(),length=bytes.readUInt32LE(4)
        if(length>1048576)return pipe.destroy()
        if(bytes.length<length+8)return
        let data
        try{data=JSON.parse(bytes.subarray(8,8+length))}catch{return pipe.destroy()}
        bytes=bytes.subarray(8+length)
        if(op===3){pipe.write(frame(4,data));continue}
        if(op===2 || data?.evt==='ERROR'){
          retryAfter=Date.now()+60000
          disconnect('error')
          return
        }
        if(data?.evt==='READY'){clearTimeout(timer);ready=true;flush()}
        if(data?.cmd==='SET_ACTIVITY')status='active'
      }
    })
  }
  function sample(config,tab,facts,delta) {
    if(!config?.enabled || !validId(config.id) || !tab.movie) return clear()
    if(appId!==config.id){clear();appId=config.id}
    const now=Date.now()
    if (facts?.ended || facts?.error) return clear()
    // Some providers temporarily omit metadata when the video is paused.
    const episode = facts?.episode || (facts?.paused ? lastEpisode : undefined)
    const key=[tab.id,tab.movie.id,tab.provider,episode?.season,episode?.episode].join(':')
    const paused = Boolean(facts?.paused && session === key && lastSample)
    if (!paused && (!facts || facts.seeking || facts.duration<=600 || !facts.width)) {
      if (now-lastSample > 10000) clear()
      return
    }
    if(key!==session){session=key;elapsed=0;lastSample=0}
    lastEpisode=episode
    if(delta>0 && !paused) elapsed+=delta
    if(delta>0 || paused) lastSample=now
    if(!lastSample || now-lastSample>10000){desired=undefined;disconnect();return}
    // Replace the live clock with a fixed label without closing the RPC connection.
    const activityKey = key + (paused ? ':paused' : ':playing')
    if(desired?.key!==activityKey) {
      desired={key:activityKey,data:presence(tab.movie,episode,elapsed,paused,now)}
    }
    if(!socket && now>=retryAfter)connect()
    else flush()
  }
  return {sample,clear,status:()=>status}
}
module.exports={createPresence,validId}
