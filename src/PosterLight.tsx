import { useEffect, useRef } from 'react'

// Only the art itself contributes. Ignore badges, menus and playback overlays.
const artwork = [
  '.poster-button img', '.hero-image', '.home-secondary img', '.detail-art img',
  '.mobile-poster img', '.mobile-hero img', '.home-resume-cover img',
  '.resume-art img', '.premiere-art img', '.upcoming-personal-art img',
].join(',')

function observeArtwork(canvas: HTMLCanvasElement) {
  const root = canvas.closest<HTMLElement>('.app, .mobile-shell')
  const output = canvas.getContext('2d')
  if (!root || !output) return

  // Downsample once per source. No pixel reads or extra requests for external artwork.
  const tiles = new Map<string, {glow:HTMLCanvasElement; preview:HTMLCanvasElement}>()
  type Region = {preview:HTMLCanvasElement;x:number;y:number;w:number;h:number}
  let previous:Region[] = []
  let held = false
  const visible = new Set<HTMLImageElement>()

  // The live field uses two colours per poster. Canvas compositing also works
  // with cross-origin images, without reading pixels or requesting them again.
  const scratch = document.createElement('canvas')
  scratch.width = scratch.height = 16
  const sample = scratch.getContext('2d')!
  const mask = document.createElement('canvas')
  mask.width = mask.height = 48
  const pen = mask.getContext('2d')!
  const fade = pen.createRadialGradient(24,24,0,24,24,24)
  fade.addColorStop(0,'#fff')
  fade.addColorStop(.45,'rgba(255,255,255,.54)')
  fade.addColorStop(.8,'rgba(255,255,255,.08)')
  fade.addColorStop(1,'transparent')
  pen.fillStyle = fade
  pen.fillRect(0,0,48,48)

  function palette(image:HTMLImageElement) {
    const key = image.currentSrc || image.src
    const cached = tiles.get(key)
    if (cached) return cached
    sample.clearRect(0,0,16,16)
    sample.imageSmoothingQuality = 'medium'
    sample.drawImage(image,0,0,16,16)
    const tones = document.createElement('canvas')
    tones.width = 1
    tones.height = 2
    const colors = tones.getContext('2d')!
    colors.imageSmoothingQuality = 'high'
    colors.drawImage(scratch,0,0,1,2)
    const glow = document.createElement('canvas')
    glow.width = glow.height = 48
    const brush = glow.getContext('2d')!
    brush.filter = 'saturate(155%)'
    brush.drawImage(tones,0,0,48,48)
    brush.filter = 'none'
    brush.globalCompositeOperation = 'destination-in'
    brush.drawImage(mask,0,0)
    if (tiles.size >= 96) tiles.delete(tiles.keys().next().value!)
    const preview = document.createElement('canvas')
    preview.width = preview.height = 16
    preview.getContext('2d')!.drawImage(scratch,0,0)
    const tile = {glow,preview}
    tiles.set(key,tile)
    return tile
  }

  const blurred = document.createElement('canvas')
  const paint = blurred.getContext('2d')!
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let wake: ReturnType<typeof setTimeout> | undefined
  let raf = 0, dirty = false, last = 0, lastPaint = 0, settle = 0

  // The catalogue unmounts on entry. Only retain its tiny artwork samples,
  // never the text, account details or actual window contents.
  function holdBackground() {
    if (held || !canvas.hasAttribute('data-ready')) return
    held = true
    lastPaint = last = 0
    changes.disconnect()
    intersection.disconnect()
    resize.disconnect()
    visible.clear()
    cancelAnimationFrame(raf)
    clearTimeout(wake)
    wake = undefined
    raf = settle = 0
    if (!previous.length) return
    const scene = document.createElement('canvas')
    const {width,height} = canvas
    scene.width = width
    scene.height = height
    const ctx = scene.getContext('2d')!
    for (const {preview,x,y,w,h} of previous) {
      ctx.drawImage(preview,x*width,y*height,w*width,h*height)
    }
    output!.save()
    output!.globalCompositeOperation = 'source-over'
    output!.globalAlpha = .76
    output!.filter = 'blur(4px)'
    output!.drawImage(scene,0,0)
    output!.restore()
  }

  function schedule() {
    if (canvas.hasAttribute('data-hold') && canvas.hasAttribute('data-ready')) {
      holdBackground()
      return
    }
    if (held) {
      held = false
      changes.observe(root!,{childList:true,subtree:true})
      resize.observe(canvas)
      track(root!,true)
    }
    dirty = true
    if (document.hidden) {
      clearTimeout(wake)
      wake = undefined
      cancelAnimationFrame(raf)
      raf = 0
    } else if (!raf && wake === undefined) raf = requestAnimationFrame(update)
  }

  function render() {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return false

    const w = 84, h = 60
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = blurred.width = w
      canvas.height = blurred.height = h
    }
    const lights = []
    const regions:Region[] = []
    const page = root!.querySelector('.page-frame')
    for (const image of visible) {
      if (!image.complete || !image.naturalWidth || (page && !page.contains(image))) continue
      const box = image.getBoundingClientRect()
      const dx = Math.min(box.right,rect.right)-Math.max(box.left,rect.left)
      const dy = Math.min(box.bottom,rect.bottom)-Math.max(box.top,rect.top)
      if (dx <= 0 || dy <= 0) continue
      const {preview,glow} = palette(image)
      regions.push({preview,x:(box.left-rect.left)/rect.width,y:(box.top-rect.top)/rect.height,
        w:box.width/rect.width,h:box.height/rect.height})
      lights.push({
        glow,
        x:(box.left + box.width/2 - rect.left)/rect.width,
        y:(box.top + box.height/2 - rect.top)/rect.height,
        weight:Math.sqrt(dx*dy/(rect.width*rect.height))
      })
    }
    // Intersection, load and resize can all report the same frame.
    if (last && regions.length && regions.length === previous.length && regions.every((r,i) => {
      const p = previous[i]
      return p.preview === r.preview && p.x === r.x && p.y === r.y && p.w === r.w && p.h === r.h
    })) return undefined
    previous = regions
    if (!lights.length) {
      const seed = canvas.parentElement?.querySelector<HTMLImageElement>('.ambient-seed')
      if (!seed?.complete || !seed.naturalWidth) return false
      lights.push({glow:palette(seed).glow,x:.42,y:.38,weight:1})
    }
    // One shared wash, then overlapping pools. Additive mixing keeps each
    // contribution independent of the order posters finish loading in.
    const total = lights.reduce((sum,light)=>sum+light.weight,0)
    paint.clearRect(0,0,w,h)
    paint.globalCompositeOperation = 'lighter'
    for (const {glow,x,y,weight} of lights) {
      const share = weight/total
      paint.globalAlpha = .44*share
      paint.drawImage(glow,23,15,2,18,0,0,w,h)
      const spread = .38 + .58*Math.sqrt(share)
      paint.globalAlpha = Math.min(.85, 2.4*share)
      paint.drawImage(glow,(x-spread)*w,(y-spread)*h,2*w*spread,2*h*spread)
    }
    return true
  }

  function update(time:number) {
    raf = 0
    if (document.hidden || held) return
    if (dirty && (!lastPaint || time-lastPaint >= 90)) {
      dirty = false
      lastPaint = time
      const ready = render()
      if (ready !== undefined) {
        canvas.toggleAttribute('data-ready',ready)
        if (!ready) { last = settle = 0; return }
        settle = time + 480
      }
    }
    if (settle && (!last || time-last >= 30)) {
      const snap = !last || reduce.matches || document.documentElement.dataset.motion === 'off' || time >= settle
      const mix = snap ? 1 : 1 - Math.exp(-Math.min(40,time-last)/115)
      // Interpolate premultiplied colours, preserving transparent areas in sparse grids.
      output!.globalCompositeOperation = 'destination-out'
      output!.globalAlpha = mix
      output!.fillRect(0,0,canvas.width,canvas.height)
      output!.globalCompositeOperation = 'lighter'
      output!.drawImage(blurred,0,0)
      output!.globalAlpha = 1
      last = time
      if (snap) settle = 0
    }
    if (canvas.hasAttribute('data-hold') && canvas.hasAttribute('data-ready')) {
      holdBackground()
      return
    }
    if (dirty || settle) {
      // Sleep between colour samples, especially on 120–180 Hz displays.
      const due = Math.min(dirty ? lastPaint + 90 : Infinity, settle ? last + 30 : Infinity)
      wake = setTimeout(() => {
        wake = undefined
        if (!held && !document.hidden) raf = requestAnimationFrame(update)
      }, Math.max(0, due - performance.now() - 5))
    }
  }

  const resize = new ResizeObserver(schedule)
  const intersection = new IntersectionObserver(entries=>{
    for (const entry of entries) {
      const image = entry.target as HTMLImageElement
      if (entry.isIntersecting && image.isConnected) { visible.add(image); resize.observe(image) }
      else { visible.delete(image); resize.unobserve(image) }
    }
    schedule()
  })
  resize.observe(canvas)
  function track(node:Node, add:boolean) {
    if (!(node instanceof Element) || node instanceof SVGElement) return
    const visit = (img:HTMLImageElement) => {
      if (add) {
        if (img.matches(artwork)) intersection.observe(img)
      } else {
        intersection.unobserve(img)
        resize.unobserve(img)
        if (visible.delete(img)) schedule()
      }
    }
    if (node instanceof HTMLImageElement) visit(node)
    else node.querySelectorAll('img').forEach(visit)
    if (node.matches('.page-frame,.catalog-scene,.catalog-content')) schedule()
  }
  track(root,true)
  const mode = new MutationObserver(schedule)
  mode.observe(canvas,{attributes:true,attributeFilter:['data-hold']})
  const changes = new MutationObserver(records=>{
    if (held) return
    for (const change of records) {
      change.removedNodes.forEach(node=>track(node,false))
      change.addedNodes.forEach(node=>track(node,true))
    }
  })
  changes.observe(root,{childList:true,subtree:true})
  const loaded = (event:Event) => {
    if (event.target instanceof HTMLImageElement && (visible.has(event.target) || event.target.matches('.ambient-seed'))) schedule()
  }
  root.addEventListener('load',loaded,true)
  root.addEventListener('error',loaded,true)
  function onScroll(event:Event) {
    if (event.target === document || (event.target instanceof Element && root!.contains(event.target) &&
        !event.target.closest('.docs-search,.header-menu,.home-genres,.home-library'))) schedule()
  }
  window.addEventListener('scroll',onScroll,{capture:true,passive:true})
  document.addEventListener('visibilitychange',schedule)
  return ()=>{
    cancelAnimationFrame(raf)
    clearTimeout(wake)
    mode.disconnect()
    changes.disconnect()
    resize.disconnect()
    intersection.disconnect()
    root.removeEventListener('load',loaded,true)
    root.removeEventListener('error',loaded,true)
    window.removeEventListener('scroll',onScroll,true)
    document.removeEventListener('visibilitychange',schedule)
    canvas.removeAttribute('data-ready')
  }
}

export function PosterLight({hold=false}:{hold?:boolean}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const allowed = matchMedia('(prefers-reduced-transparency: no-preference) and (forced-colors: none)')
    let stop: (()=>void) | undefined
    const sync = ()=>{
      stop?.()
      stop = allowed.matches && ref.current ? observeArtwork(ref.current) : undefined
    }
    sync()
    allowed.addEventListener('change',sync)
    return ()=>{allowed.removeEventListener('change',sync);stop?.()}
  },[])
  return <canvas ref={ref} className="nova-poster-light" data-hold={hold ? "" : undefined}/>
}
