import { useEffect, useRef } from 'react'
import type { RemoteTab } from './types'

// Blend small colour fields, never re-render the page for a new video frame.
export function SceneLight({player}:{player:RemoteTab}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const {id,provider,translation} = player
  useEffect(()=>{
    const canvas = ref.current
    const read = window.kadr?.sceneColors
    const output = canvas?.getContext('2d')
    if (!canvas || !output || !read) return
    const allowed = matchMedia('(prefers-reduced-transparency: no-preference) and (forced-colors: none)')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const tiny = document.createElement('canvas')
    tiny.width=32
    tiny.height=18
    const ctx = tiny.getContext('2d')!
    const field = document.createElement('canvas')
    field.width=32
    field.height=18
    const blur = field.getContext('2d')!
    const frame = ctx.createImageData(32,18)
    let closed=false, busy=false, timer=0, raf=0, previousTime=-1, failures=0
    let start=0, last=0

    function blend(now:number) {
      if (closed || document.hidden) return
      const done = now-start >= 520 || reduced.matches || document.documentElement.dataset.motion === 'off'
      if (done || now-last >= 32) {
        output!.globalAlpha = done ? 1 : 1-Math.exp(-(now-last)/190)
        output!.drawImage(field,0,0)
        last=now
      }
      if (!done) raf=requestAnimationFrame(blend)
    }

    function paint(pixels:number[]) {
      frame.data.set(pixels)
      ctx.putImageData(frame,0,0)
      // Crop letterboxing and overscan the blur so its edges stay opaque.
      // Keep the colour at each side aligned with that side of the player.
      // Discard the usual black bars at the top and bottom.
      blur.filter='blur(2.6px) saturate(135%)'
      blur.globalCompositeOperation='copy'
      blur.drawImage(tiny,0,2,32,14,-4,-4,40,26)
      cancelAnimationFrame(raf)
      if (!canvas!.hasAttribute('data-ready')) {
        output!.globalAlpha=1
        output!.drawImage(field,0,0)
        canvas!.setAttribute('data-ready','')
      } else {
        last=start=performance.now()
        raf=requestAnimationFrame(blend)
      }
    }

    async function sample() {
      if (closed || busy || document.hidden || !allowed.matches) return
      busy=true
      const result = await read!(id,provider,translation,previousTime).catch(()=>null)
      busy=false
      if (closed || document.hidden || !allowed.matches) return
      if (result) {
        failures=0
        if (result.pixels?.length === 32*18*4) {
          previousTime=result.time
          paint(result.pixels)
        }
      } else if (++failures >= 3) {
        previousTime=-1
        canvas!.removeAttribute('data-ready')
      }
      // Never queue up work when a provider responds slowly.
      timer=window.setTimeout(sample,failures>=3 ? 2500 : result?.pixels ? 600 : 950)
    }
    function sync() {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      if (!allowed.matches) {canvas!.removeAttribute('data-ready'); previousTime=-1}
      if (!document.hidden && allowed.matches) void sample()
    }
    document.addEventListener('visibilitychange',sync)
    allowed.addEventListener('change',sync)
    sync()
    return ()=>{
      closed=true
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange',sync)
      allowed.removeEventListener('change',sync)
      canvas.removeAttribute('data-ready')
    }
  },[id,provider,translation])
  return <canvas ref={ref} width={32} height={18} className="nova-scene-light"/>
}
