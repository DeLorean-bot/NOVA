import { startTransition, useEffect, useRef, useState } from 'react'

// Keep text, focus targets and poster geometry in the grid. Only nearby rows need
// decoded bitmaps, hover controls and SVG paths. The buffer covers fast wheels.
const cards = new WeakMap<Element, (visible: boolean) => void>()
const ranges = new WeakMap<Element | Document, IntersectionObserver>()

function observerFor(node: Element) {
  // A viewport margin cannot extend through an intermediate scrolling container.
  const root = node.closest('.catalog-content') ?? document
  let range = ranges.get(root)
  if (!range) {
    range = new IntersectionObserver(entries => {
      startTransition(() => {
        for (const entry of entries) {
          if (!entry.isIntersecting && entry.target.contains(document.activeElement)) continue
          cards.get(entry.target)?.(entry.isIntersecting)
        }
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
    cards.set(node, setNear)
    range.observe(node)
    return () => {
      cards.delete(node)
      range.unobserve(node)
    }
  }, [])
  return { element, near }
}
