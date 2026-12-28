// Legacy keys stay in place. Other accounts cannot inherit the first library.
let prefix = ''
export const accountKey = (key:string) => prefix + key

export async function openLibrary(id:string, consent = false) {
  const owner = localStorage.getItem('nova.library.owner')
  if (!owner) {
    const keys = Object.keys(localStorage).filter(k => /^(nova\.mobile\.|nova\.sync\.|nova\.tv\.local$)/.test(k))
    if (keys.length && !consent) return false
    if (keys.length && !localStorage.getItem('nova.library.backup')) {
      const backup = Object.fromEntries(keys.map(k => [k,localStorage.getItem(k)]))
      localStorage.setItem('nova.library.backup', JSON.stringify(backup))
    }
  }
  // A damaged stored library must not be replaced by an empty collection on mount.
  const target = !owner || owner===id ? '' : 'nova.user.' + id + '.'
  const raw = localStorage.getItem(target+'nova.mobile.library')
  if(raw !== null){
    const library=JSON.parse(raw)
    if(!library || typeof library!=='object' || Array.isArray(library))throw Error('Invalid library')
  }
  if (window.kadr && !await window.kadr.accountLibrary(id,consent)) return false
  if (!owner) localStorage.setItem('nova.library.owner',id)
  prefix = target
  return true
}
