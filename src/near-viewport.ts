// Keep one observer per margin instead of creating a new observer for every card.
const observers = new Map<number, IntersectionObserver>()
const actions = new WeakMap<Element, () => void>()

export function whenNear(node: Element, margin: number, action: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    action()
    return () => {}
  }
  let observer = observers.get(margin)
  if (!observer) {
    observer = new IntersectionObserver((entries, current) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        current.unobserve(entry.target)
        const run = actions.get(entry.target)
        actions.delete(entry.target)
        run?.()
      }
    }, { rootMargin: margin + 'px' })
    observers.set(margin, observer)
  }
  actions.set(node, action)
  observer.observe(node)
  return () => {
    observer.unobserve(node)
    actions.delete(node)
  }
}
