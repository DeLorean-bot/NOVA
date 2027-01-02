// One timer per player. Provider changes and episode transitions keep the deadline.
function cancel(tab) {
  if (!tab?.sleep) return
  clearTimeout(tab.sleep.handle)
  delete tab.sleep
}

function set(tab, minutes, expire) {
  if (tab?.kind !== 'player' || ![0, 15, 30, 60].includes(minutes)) return false
  cancel(tab)
  if (minutes) {
    const delay = minutes * 60000
    const timer = { until: Date.now() + delay }
    timer.handle = setTimeout(() => {
      if (tab.sleep !== timer) return
      delete tab.sleep
      expire(tab)
    }, delay)
    tab.sleep = timer
  }
  return true
}

module.exports = { set, cancel }
