import { useEffect, useRef } from 'react'
import { noiseGLSL } from './startupBurn'
import { useReducedMotion } from './kit/reduced-motion'

const flame = noiseGLSL + `
uniform float heat;
uniform vec2 touch;
float swirl(vec2 p) {
  return noise(p)+.52*noise(p*2.1)+.27*noise(p*4.3)+.12*noise(p*8.6)+.06*noise(p*17.);
}
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  vec2 p=vec2(uv.x*size.x/size.y,uv.y);
  float y=p.y/(1.+light*.55);
  y/=1.+touch.y*.36*exp(-24.*pow(abs(p.x-touch.x),2.));
  vec2 q=vec2(p.x*5.,y*3.-t*.76);
  float w=swirl(q*.7+vec2(1.,t*.2));
  float smoke=swirl(q+vec2(w,.4*w)-vec2(0.,t*.26));
  float f=.24-y+.24*smoke+.16*w+.05*sin(p.x*9.+t*.62);
  vec3 c=vec3(.014,.022,.054);
  c+=vec3(.045,.075,.34)*exp(-abs(f)*6.);
  c+=vec3(.04,.16,.67)*smoothstep(-.085,.12,f);
  c+=vec3(.035,.39,.35)*smoothstep(.04,.23,f);
  c+=vec3(.46,.42,.29)*smoothstep(.2,.37,f);
  vec2 grid=p*18.-vec2(.22*sin(t+8.*p.y),t*1.9);
  vec2 cell=floor(grid);
  float seed=hash(cell+17.9);
  float d=length((fract(grid)-.18-.64*vec2(seed,hash(cell+3.)))*vec2(1.,.69));
  c+=vec3(.54,.82,1.)*(exp(-d*47.)+.11*exp(-d*9.))*step(.57,seed)*(1.-smoothstep(.16,.88,p.y));
  vec3 hot = vec3(c.b*1.07,c.g*.45+c.r*.35,c.r*.24+.018);
  pixel=vec4(mix(c,hot,heat),1.);
}`

export function AuthFire({scene,invalid,failures}:{scene:string;invalid:boolean;failures:number}) {
  const ref=useRef<HTMLCanvasElement>(null)
  const change=useRef(0)
  const failure=useRef(0),anger=useRef(0),pulse=useRef(-1000)
  useEffect(()=>{failure.current=invalid?performance.now():0;anger.current=Math.min(1,.24*failures+.26)},[invalid,failures])
  const still=useReducedMotion() || document.documentElement.dataset.motion==='off'
  useEffect(()=>{change.current=performance.now()},[scene])
  useEffect(()=>{
    const canvas=ref.current!
    const gl=canvas.getContext('webgl2',{alpha:false,depth:false,antialias:false,powerPreference:'low-power'})
    if(!gl)return
    const program=gl.createProgram()!
    for(const [kind,source] of [[gl.VERTEX_SHADER,`#version 300 es
      void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`],[gl.FRAGMENT_SHADER,flame]] as const){
      const shader=gl.createShader(kind)!
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      gl.attachShader(program,shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return}
    gl.useProgram(program)
    const time=gl.getUniformLocation(program,'t'), boost=gl.getUniformLocation(program,'light')
    const heat=gl.getUniformLocation(program,'heat')
    const touch=gl.getUniformLocation(program,'touch')
    let x=0,lift=0,pointer=0,weight=0
    const move=(event:PointerEvent)=>{
      pointer=event.clientX/Math.max(1,canvas.clientHeight)
      weight=Math.max(0,event.clientY/canvas.clientHeight*2-1)
    }
    const leave=()=>{weight=0}
    const type=()=>{pulse.current=performance.now()}
    if(!still){
      window.addEventListener('input',type)
      window.addEventListener('pointermove',move)
      window.addEventListener('pointerout',leave)
    }
    let frame=0,last=-100,temperature=0
    function draw(now:number){
      if(!gl)return
      if(!still)frame=requestAnimationFrame(draw)
      if(document.hidden||now-last<32)return
      const elapsed=Math.min(100,now-last)
      last=now
      const target=!still&&failure.current&&now-failure.current<1650?anger.current:0
      temperature+=(target-temperature)*(1-Math.exp(-elapsed/(target?175:430)))
      gl.uniform1f(heat,temperature)
      x+=(pointer-x)*(1-Math.exp(-elapsed/120))
      lift+=(weight-lift)*(1-Math.exp(-elapsed/230))
      gl.uniform2f(touch,x,lift)
      const phase=Math.min(1,(now-change.current)/850)
      gl.uniform1f(time,now/1000)
      gl.uniform1f(boost,still?0:Math.sin(phase*3.14159)*(1.-phase)*1.6+.32*Math.exp(-(now-pulse.current)/210))
      gl.drawArrays(gl.TRIANGLES,0,3)
      if(!canvas.dataset.ready)canvas.dataset.ready='true'
    }
    const observer=new ResizeObserver(()=>{
      const scale=Math.min(1,1152/canvas.clientWidth,800/canvas.clientHeight)
      canvas.width=Math.round(canvas.clientWidth*scale)
      canvas.height=Math.round(canvas.clientHeight*scale)
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.uniform2f(gl.getUniformLocation(program,'size'),canvas.width,canvas.height)
      cancelAnimationFrame(frame)
      last=-100
      draw(performance.now())
    })
    observer.observe(canvas)
    return ()=>{window.removeEventListener('input',type);window.removeEventListener('pointermove',move);window.removeEventListener('pointerout',leave);observer.disconnect();cancelAnimationFrame(frame);gl.deleteProgram(program)}
  },[still])
  return <canvas aria-hidden="true" ref={ref}/>
}
