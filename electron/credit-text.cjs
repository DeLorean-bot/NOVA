const {spawn}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs')
const readline=require('node:readline')

const {detectText}=require('./credit-signals.cjs')
const hasCredits=text=>detectText(text)
let worker, idle, disabled=false, pending
function scan(jpeg) {
  if(process.platform!=='win32'||disabled||pending)return Promise.resolve(false)
  clearTimeout(idle)
  if(!worker){
    const script=fs.readFileSync(path.join(__dirname,'credit-text.ps1'),'utf8')
    const child=worker=spawn(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','ignore']})
    const stop=()=>{
      if(worker!==child)return
      disabled=true;worker=null;pending?.(false)
      child.kill()
    }
    child.on('error',stop).on('exit',stop)
    child.stdin.on('error',stop)
    readline.createInterface({input:child.stdout}).on('line',line=>{
      if(worker===child)pending?.(Buffer.from(line,'base64').toString())
    })
  }
  const child=worker
  return new Promise(resolve=>{
    const timer=setTimeout(()=>{pending?.(false);child.kill()},4500)
    pending=value=>{
      clearTimeout(timer);pending=null;resolve(value)
      idle=setTimeout(()=>{if(worker===child){worker=null;child.stdin.end()}},15000)
      idle.unref()
    }
    child.stdin.write(jpeg.toString('base64')+'\n')
  })
}


// Suppress slowly changing background colours behind bright or dark type.
// Work on a reduced bitmap in memory. Never save the captured image.
async function contrast(image,current) {
  const {nativeImage}=require('electron')
  const small=image.resize({width:120,height:68,quality:'good'}).resize({width:1200,height:680,quality:'good'})
  const bg=small.toBitmap({scaleFactor:1})
  const pixels=image.resize({width:1200,height:680}).toBitmap({scaleFactor:1})
  for(let offset=0;offset<pixels.length;offset+=524288){
    await new Promise(resolve=>setImmediate(resolve))
    if(!current())return null
    const end=Math.min(offset+524288,pixels.length)
    for(let i=offset;i<end;i+=4){
      const diff=pixels[i]-bg[i]+2*(pixels[i+1]-bg[i+1])+pixels[i+2]-bg[i+2]
      const gray=Math.max(0,Math.min(255,126+diff))
      pixels[i]=pixels[i+1]=pixels[i+2]=gray
    }
  }
  return nativeImage.createFromBitmap(pixels,{width:1200,height:680})
}
async function recognize(image,current=()=>true,{history=[[],[]],time=0,movie={},cache={},fingerprint}={}){
  if(process.platform!=='win32'||disabled||pending||!current())return false
  // Reuse just one frame's readings. Replay them at the new timestamp so
  // the rolling window of cast and crew signals still advances.
  if(!fingerprint || cache.fingerprint!==fingerprint){
    cache.fingerprint=fingerprint
    cache.text=[]
  }
  for(let pass=0;pass<2;pass++){
    if(!current())return false
    let text=cache.text[pass]
    if(text===undefined){
      if(pending||disabled)return false
      const input=pass ? (await contrast(image,current))?.toJPEG(94) : image.resize({width:1280}).toJPEG(94)
      if(!input||!current())return false
      text=await scan(input)
      if(text===false || !current())return false
      cache.text[pass]=text
    }
    const readings=text.split('\f')
    for(let i=0;i<readings.length;i++){
      if(detectText(readings[i],history[i],time,movie))return true
    }
  }
  return false
}
module.exports={recognize,hasCredits}
