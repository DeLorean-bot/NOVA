// Transparent centre exposes the live app. The opaque perimeter is the splash.
export const noiseGLSL = `#version 300 es
out highp vec4 pixel;
precision highp float;
uniform vec2 size;
uniform float t;
uniform float light;
float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q,q.yzx + 33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y)-.5;
}
`
const fragment = noiseGLSL + `void main(){
  vec2 p=(gl_FragCoord.xy-.5*size)/length(size);
  float d=length(p);
  float wave=t*(.32+.34*t);
  vec3 base=mix(vec3(.023,.027,.045),vec3(.972,.976,.994),light);
  if(d>wave+.20){pixel=vec4(base,1.);return;}
  if(d<wave-.20){pixel=vec4(0.);return;}
  float k=smoothstep(.0,.09,wave);
  vec2 drift=vec2(.0,t*.055);
  float rough=.089*noise(p*10.)+.033*noise(p*33.-drift*9.)
             +.014*noise(p*85.)+.006*noise(p*196.-drift*18.);
  float edge=d-wave+k*rough;
  float lower=1.-smoothstep(-.13,.01,p.y);
  float tongues=.5+noise((p-drift)*vec2(93.,19.))+.34*noise((p-drift)*vec2(191.,42.));
  float fire=edge+k*(.009+lower*.083*tongues);
  float alpha=smoothstep(-.013,.004,fire);
  float halo=exp(-abs(edge)*31.);
  vec3 col=mix(base,vec3(.27,.13,.62),halo*.42);
  col=mix(col,vec3(.073,.025,.16),1.-smoothstep(.003,.007,edge));
  col+=vec3(.37,.16,1.)*exp(-abs(edge-.004)*185.);
  vec3 hot=mix(vec3(.32,.13,1.),vec3(1.,.135,.038),lower);
  col=mix(col,hot,(1.-smoothstep(-.001,.002,edge))*.91);
  col+=vec3(1.,.31,.09)*exp(-abs(fire)*135.);
  col+=vec3(1.45,1.3,1.12)*exp(-abs(edge+.001)*235.);
  col+=vec3(.9,.35,.1)*exp(-d*16.-t*8.);
  vec2 cell=(p-vec2(.018,.14)*t)*85.;
  float seed=hash(floor(cell));
  float spark=(1.-smoothstep(.014,.097,length(fract(cell)-.5)))*
    step(.83,seed)*(1.-smoothstep(.02,.135,abs(edge)))*k;
  col=mix(col,vec3(1.,.57+seed*.36,.44),spark);
  pixel=vec4(col,max(alpha,spark));
}`

export function startupBurn(canvas: HTMLCanvasElement, start: number, duration: number) {
  const gl = canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,powerPreference:'low-power',failIfMajorPerformanceCaveat:true})
  if (!gl) return
  const program = gl.createProgram()
  if (!program) return
  function compile(type: number, code: string) {
    if (!gl || !program) return
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader,code)
    gl.compileShader(shader)
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  compile(gl.VERTEX_SHADER, `#version 300 es
    void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`)
  compile(gl.FRAGMENT_SHADER, fragment)
  gl.linkProgram(program)
  let frame = 0
  const cleanup = () => {
    cancelAnimationFrame(frame)
    gl.useProgram(null)
    gl.deleteProgram(program)
    if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  const complete = gl.getExtension('KHR_parallel_shader_compile')
  const ready = () => {
    if (complete && !gl.getProgramParameter(program,complete.COMPLETION_STATUS_KHR)) {
      frame=requestAnimationFrame(ready)
      return
    }
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return
    gl.useProgram(program)
    const scale=Math.min(1,1152/Math.max(canvas.clientWidth,canvas.clientHeight))
    canvas.width=Math.round(canvas.clientWidth*scale)
    canvas.height=Math.round(canvas.clientHeight*scale)
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.uniform2f(gl.getUniformLocation(program,'size'),canvas.width,canvas.height)
    gl.uniform1f(gl.getUniformLocation(program,'light'),document.documentElement.dataset.theme==='light'?1:0)
    const time=gl.getUniformLocation(program,'t')
    const draw=()=>{
      const progress=(performance.now()-start)/duration
      if(progress>=1 || gl.isContextLost()) {canvas.hidden=true;return}
      if(progress>=0){
        gl.uniform1f(time,progress)
        gl.drawArrays(gl.TRIANGLES,0,3)
        if (!canvas.dataset.ready) canvas.dataset.ready='true'
      }
      frame=requestAnimationFrame(draw)
    }
    draw()
  }
  ready()
  return cleanup
}
