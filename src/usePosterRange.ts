import { startTransition, useEffect, useRef, useState } from 'react'

// Keep text, focus targets and poster geometry in the grid. Only nearby rows need
// decoded bitmaps, hover controls and SVG paths. The buffer covers fast wheels.
const cards = new WeakMap<Element, (visible: boolean) => void>()
const mounted = new WeakSet<Element>()
const ranges = new WeakMap<Element | Document, IntersectionObserver>()

function observerFor(node: Element) {
  // A viewport margin cannot extend through an intermediate scrolling container.
  const root = node.closest('.catalog-content') ?? document
  let range = ranges.get(root)
  if (!range) {
    // Retain only the last departing row during a direction change. Release
    // older rows in the same React batch that brings new posters into range.
    let trailing: Element[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    function release() {
      for (const node of trailing) {
        if (node.contains(document.activeElement)) continue
        mounted.delete(node)
        cards.get(node)?.(false)
      }
      trailing = []
    }
    range = new IntersectionObserver(entries => {
      startTransition(() => {
        const leaving: Element[] = []
        for (const {target, isIntersecting} of entries) {
          if (!cards.has(target)) continue
          if (isIntersecting) {
            const index = trailing.indexOf(target)
            if (index >= 0) trailing.splice(index, 1)
            mounted.add(target)
            cards.get(target)?.(true)
          } else if (mounted.has(target)) leaving.push(target)
        }
        if (!leaving.length) return
        clearTimeout(timer)
        trailing.push(...leaving.slice(0, -8))
        release()
        trailing = leaving.slice(-8)
        timer = setTimeout(() => startTransition(release), 320)
      })
    }, { root, rootMargin: '440px 0px' })
    ranges.set(root, range)
  }
  return range
}

export function usePosterRange(eager: boolean) {
  const element = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(eager || typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const node = element.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const range = observerFor(node)
    if (eager) mounted.add(node)
    cards.set(node, setNear)
    range.observe(node)
    return () => {
      mounted.delete(node)
      cards.delete(node)
      range.unobserve(node)
    }
  }, [])
  return { element, near }
}
