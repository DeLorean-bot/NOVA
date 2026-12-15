// Transparent, short-lived light pass behind the 2D titles. Coordinates in CSS pixels.
const vertex = 'attribute vec2 p; void main(){gl_Position=vec4(p,0.,1.);}'
const fragment = `
precision highp float;
uniform float time;
uniform vec2 centers[4];
uniform vec3 colors[4];
uniform sampler2D icons;

float hash(vec2 p) {
  vec3 u = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  u += dot(u,u.yzx+33.33);
  return fract((u.x+u.y)*u.z);
}
vec4 readTile(vec2 p) { return texture2D(icons,p/400.+.5); }

void main() {
  vec2 p = (gl_FragCoord.xy / 640. - .5) * vec2(400.,-400.);
  float r = length(p);
  float surge = smoothstep(.60,.87,time)*(1.-smoothstep(.93,1.18,time));
  vec2 q = p / max(1.,r);
  float wave = sin(.11*r-23.*time+2.*q.y);
  vec2 lens = p + q * surge * (6.*wave + 4.*sin(q.x*6.+time*9.));
  vec3 light = vec3(0.);
  vec2 offset = vec2(0.);
  float grain = hash(floor(p*1.5+time*vec2(16.,-21.)));
  float dust = 0.;
  float fade = smoothstep(.0,.11,time)*(1.-smoothstep(.87,1.,time));
  for(int i=0;i<4;i++){
    vec2 c = centers[i];
    vec2 n = normalize(c+vec2(.01));
    vec2 d = lens-c;
    vec2 tangent = vec2(n.y,-n.x);
    float tail = dot(d,tangent);
    float side = dot(d,n) + .003*tail*tail;
    float dist = length(d);
    float halo = exp(-dist*dist/1800.)*.32 + .11*exp(-dist*dist/5600.);
    float strand = exp(-side*side/590.-abs(tail)/31.)*smoothstep(3.,21.,tail);
    float amount = smoothstep(9.,31.,tail)*exp(-side*side/940.-abs(tail)/65.);
    offset -= amount*tangent*(grain*92.-20.);
    offset += amount*n*(hash(floor(p.yx*2.))-.5)*38.;
    dust += amount;
    light += colors[i] * (halo+strand*(.35+1.9*grain*grain))*fade;
  }
  vec2 uv = lens+offset;
  vec4 body = readTile(uv);
  vec4 blur = vec4(0.);
  for(int j=0;j<12;j++){
    float a = float(j)*2.39996;
    vec2 v = vec2(cos(a),sin(a));
    blur += readTile(uv + v*(1.+float(j)*.55+surge*3.));
  }
  blur /= 12.;
  float dissolve = min(.96,dust*1.8);
  vec4 tile = mix(mix(body,blur,.12),body,dissolve);
  light += blur.rgb*(.84+.58*surge)*(1.-dissolve);
  float ring = abs(length(lens)-28.-64.*max(0.,time-.88));
  light += surge * (.5+.35*wave) * exp(-ring*.11) * vec3(.38+.24*q.x,.46,.91);
  vec3 bloom = 1.-exp(-light);
  vec3 rgb = tile.rgb + bloom*(1.-tile.a*.62);
  float alpha = max(tile.a,max(max(rgb.r,rgb.g),rgb.b));
  gl_FragColor = vec4(rgb,alpha)*(1.-smoothstep(160.,200.,r));
}`

export function orbitLight(canvas: HTMLCanvasElement, palette: string[]) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' })
  if (!gl) return
  const program = gl.createProgram()
  if (!program) return
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return }
  gl.useProgram(program)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW)
  const pos = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(pos)
  gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0)
  const centers = gl.getUniformLocation(program, 'centers[0]')
  const time = gl.getUniformLocation(program, 'time')
  gl.uniform3fv(gl.getUniformLocation(program, 'colors[0]'), palette.flatMap(hex =>
    [1,3,5].map(i => (parseInt(hex.slice(i,i+2),16) / 255) ** 2)))
  let disposed = false
  return {
    render(t: number, points: number[], source: HTMLCanvasElement) {
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source)
      gl.uniform1f(time,t)
      gl.uniform2fv(centers,points)
      gl.drawArrays(gl.TRIANGLES,0,3)
    },
    dispose() {
      if (disposed) return
      disposed = true
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.deleteTexture(texture)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }
}
