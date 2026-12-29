// Visual feedback only. Clicks, touch scrolling and long-press menus remain native.
export function installPressResponse() {
  const events = new AbortController()
  const options = { signal: events.signal, capture: true, passive: true }
  let active: { button: HTMLButtonElement; id: number | string; x: number; y: number } | undefined
  let timer = 0

  function clear() {
    clearTimeout(timer)
    if (active) delete active.button.dataset.contact
    active = undefined
  }

  function begin(target: EventTarget | null, id: number | string, x = 0, y = 0, touch = false) {
    clear()
    const button = target instanceof Element ? target.closest('button') : null
    if (!button || button.matches(':disabled,[aria-disabled=true],.glass-toggle') ||
        button.closest('.mobile-nav,.segments,[inert]')) return
    active = { button, id, x, y }
    const show = () => { button.dataset.contact = 'down' }
    // A scrolling thumb should not make a whole row of posters pulse.
    if (touch && button.matches('.mobile-card,.mobile-card-open,.card-badge,.poster-button,.resume-open,.mobile-hero,.home-genre-items button'))
      timer = window.setTimeout(show, 55)
    else show()
  }

  document.addEventListener('pointerdown', e => {
    if (e.isPrimary && e.button === 0) begin(e.target, e.pointerId, e.clientX, e.clientY, e.pointerType === 'touch')
  }, options)
  document.addEventListener('pointermove', e => {
    if (!active || active.id !== e.pointerId) return
    if (e.pointerType === 'touch') {
      if (Math.hypot(e.clientX - active.x, e.clientY - active.y) > 9) clear()
    } else if (!(e.target instanceof Node && active.button.contains(e.target))) clear()
  }, options)
  const end = (e: PointerEvent) => { if (active?.id === e.pointerId) clear() }
  document.addEventListener('pointerup', end, options)
  document.addEventListener('pointercancel', end, options)
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) end(e) }, options)
  document.addEventListener('keydown', e => {
    if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) begin(e.target, e.key)
    if (e.key === 'Escape') clear()
  }, options)
  document.addEventListener('keyup', e => { if (active?.id === e.key) clear() }, options)
  document.addEventListener('focusout', () => { if (typeof active?.id === 'string') clear() }, options)
  document.addEventListener('contextmenu', clear, options)
  document.addEventListener('visibilitychange', clear, options)
  window.addEventListener('blur', clear, { signal: events.signal })
  return () => { clear(); events.abort() }
}

