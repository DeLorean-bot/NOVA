import { useEffect, useRef } from 'react'
import mark from './assets/nova-mark.png'
import { orbitLight } from './orbit-light'
import './nova-orbit.css'

import netflix from './assets/studios/Netflix_2016_N_logo.svg'
import prime from './assets/studios/Amazon_Prime_Video_logo.svg'
import hbo from './assets/studios/HBO_logo.svg'
import appleTV from './assets/studios/Apple_TV_Plus_Logo.svg'

const studios = [
  ['#ff1736', netflix, 30, 54],
  ['#28cfff', prime, 92, 28],
  ['#c178ff', hbo, 74, 30],
  ['#ffb83d', appleTV, 78, 30],
] as const
const clamp = (x: number) => Math.min(1, Math.max(0, x))
function orbit(t: number, i: number) {
  const angle = i * Math.PI / 2 - .72 + 1.7 * t + 3.6 * t ** 3
  const radius = 134 * (1 - t ** 2.45)
  return [Math.cos(angle) * radius, Math.sin(angle) * radius * .85]
}

// Tint the alpha mask once, then use the same silhouette for the core and its bloom.
function sprite([color, url, w, h]: typeof studios[number]) {
  const image = new Image()
  const surface = document.createElement('canvas')
  surface.width = w * 3
  surface.height = h * 3
  image.onload = () => {
    const paint = surface.getContext('2d')
    if (!paint) return
    paint.drawImage(image, 0, 0, surface.width, surface.height)
    paint.globalCompositeOperation = 'source-in'
    const tint = paint.createLinearGradient(0,0,0,h*3)
    tint.addColorStop(0, color)
    tint.addColorStop(.52, url === netflix ? '#ff5060' : '#fff')
    tint.addColorStop(1, color)
    paint.fillStyle = tint
    paint.fillRect(0,0,surface.width,surface.height)
  }
  image.src = url
  return surface
}

export function NovaOrbit({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const glow = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const source = ref.current
    const ctx = source?.getContext('2d')
    if (!source || !ctx || !glow.current || still) return
    const sprites = studios.map(sprite)
    const light = orbitLight(glow.current, studios.map(([color]) => color))
    source.hidden = !!light
    const start = performance.now()
    let frame = 0
    const draw = (now: number) => {
      const elapsed = (now - start) / 1520
      const t = clamp(elapsed)
      ctx.setTransform(2, 0, 0, 2, 400, 400)
      ctx.clearRect(-200, -200, 400, 400)
      if (elapsed >= 1.18) { light?.dispose(); return }
      if (t < 1) studios.forEach(([color], i) => {
        const [x,y] = orbit(t, i)
        const alpha = clamp(t * 8) * clamp((1 - t) * 5)
        ctx.save()
        ctx.fillStyle = color
        for (let j = 0; j < 140; j++) {
          const age = j / 140
          const [px,py] = orbit(Math.max(0, t - age * .18), i)
          ctx.globalAlpha = alpha * (1 - age) * .86
          ctx.fillRect(px + Math.sin(j * 33) * age * 32, py + Math.cos(j * 7) * age * 32, 1.5, 1.5)
        }
        ctx.globalAlpha = alpha
        ctx.translate(x,y)
        const size = (.65 + .35 * alpha) * clamp((1 - t) * 4)
        ctx.scale(size,size)
        const [, , w, h] = studios[i]
        ctx.rotate(.09 * Math.sin(i*1.6+t*5))
        ctx.shadowBlur = 14
        ctx.shadowColor = color
        ctx.drawImage(sprites[i], -w/2,-h/2,w,h)
        ctx.restore()
      })
      light?.render(elapsed, studios.flatMap((_,i) => orbit(t,i)), source)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(frame); light?.dispose() }
  }, [still])
  return <div className="nova-orbit" data-still={still} aria-hidden="true">
    {!still && <><canvas ref={glow} width={640} height={640}/><canvas ref={ref} width={800} height={800}/></>}
    {!still && <i style={{maskImage: 'url(' + mark + ')'}}/>}
    <img className="nova-mark" src={mark} alt=""/>
  </div>
}
