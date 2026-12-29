// Only analyse the embedded player's own image. Retain row densities, never frames.
const width=256, height=144
function lines(bytes) {
  if(bytes.length!==width*height*4)return null
  const rows=[], bands=[]
  let band
  let dark=0, ink=0, runs=0, gap=2
  for(let y=15;y<height-20;y++){
    let bright=0, edges=0, left=width, right=0, lit=false
    for(let x=32;x<width-32;x++){
      const i=(y*width+x)*4
      const luma=(bytes[i]+2*bytes[i+1]+bytes[i+2])/4
      if(luma<32) dark++
      const white=luma>72 && Math.abs(bytes[i]-bytes[i+2])<50
      if(white){
        bright++
        if(!lit)edges++
        left=Math.min(left,x)
        right=x
      }
      lit=white
    }
    if(bright>=3) {
      if(gap>=1){
        runs++
        band={top:y,bottom:y,left,right,edges:0}
        bands.push(band)
      }
      band.bottom=y
      band.left=Math.min(left,band.left)
      band.right=Math.max(right,band.right)
      band.edges=Math.max(edges,band.edges)
      gap=0
    } else gap++
    ink+=bright
    rows.push(bright)
  }
  const count=rows.length*(width-64)
  if(dark<count*.88 || ink<count*.002 || ink>count*.08)return null
  // A credit card has a role and a name, with many separate letter strokes.
  // Exclude subtitles, corner watermarks and the bottom control strip.
  const text=bands.filter(b=>b.bottom>b.top && b.edges>=5)
  const card=dark>count*.94 && text.length>=2 && text.length<=4 &&
    text.every(b=>b.top>=33 && b.bottom<=105 && b.bottom-b.top<18 &&
      b.right-b.left>=25 && Math.abs(b.left+b.right-width)<36) &&
    Math.abs(text[0].top+text.at(-1).bottom-height)<28
  return card || runs>=4 ? {rows,card,runs} : null
}
function motion(a,b){
  if(!a||!b)return 0
  let best=0,shift=0,stationary=0
  for(let d=-20;d<=20;d++){
    let ab=0,aa=0,bb=0
    for(let y=20;y<b.length-20;y++){
      ab+=a[y+d]*b[y];aa+=a[y+d]**2;bb+=b[y]**2
    }
    const similarity=ab/Math.sqrt(aa*bb||1)
    if(!d) stationary=similarity
    if(similarity>best){best=similarity;shift=d}
  }
  return shift>=2 && best>.68 && best>stationary+.15 ? shift : 0
}
const {recognize}=require('./credit-text.cjs')
const {createHash}=require('node:crypto')
function thumbnail(image){
  return image.resize({width,height,quality:'good'}).toBitmap({scaleFactor:1})
}
async function visual(wc,current,first){
  let previous, speed
  for(let i=0;i<3;i++){
    if(i) await new Promise(resolve=>setTimeout(resolve,680))
    if(!current()||wc.isDestroyed())return false
    let bytes=first
    if(i){
      const image=await wc.capturePage()
      if(image.isEmpty() || !current())return false
      bytes=thumbnail(image)
    }
    const sample=lines(bytes)
    if(!sample)return false
    if(i){
      if(previous.card && sample.card)return current()
      if(previous.runs<4 || sample.runs<4)return false
      const shift=motion(previous.rows,sample.rows)
      if(!shift || (speed && Math.abs(shift-speed)>2))return false
      speed=shift
    }
    previous=sample
  }
  return current()
}
async function detectRoll(wc,current,context){
  if(!current())return false
  const frame=await wc.capturePage()
  if(!current()||frame.isEmpty())return false
  // A title card may be superimposed over illustrations or live video.
  // Let either signal finish first without waiting for the slower detector.
  return new Promise(resolve=>{
    let remaining=2
    const result=found=>{if(found&&current())resolve(true);else if(!--remaining)resolve(false)}
    const bytes=thumbnail(frame)
    const fingerprint=createHash('sha256').update(bytes).digest('hex')
    visual(wc,current,bytes).then(result,()=>result(false))
    recognize(frame,current,{...context,fingerprint}).then(result,()=>result(false))
  })
}
module.exports={detectRoll}
