import { accountKey } from '../../src/accountStorage'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apply, merge, observe } from '../../electron/library-sync.cjs'
import type { SyncLibrary, SyncRecords as Records } from './sync-types'

type Pairing = { host: string; secret: string }
type Connection = 'inactive' | 'connecting' | 'synced' | 'unavailable'
let port: MessagePort | undefined
let sequence = 0
const pending = new Map<number, (packet?: string) => void>()
type MobileEvent = { event: string; data?: unknown }
const updateListeners = new Set<(message: MobileEvent) => void>()
const updatesByEvent = new Map<string, MobileEvent>()

export function subscribeMobileEvents(listener: (message: MobileEvent) => void) {
  updateListeners.add(listener)
  updatesByEvent.forEach(listener)
  updatesByEvent.delete('open-updates')
  return () => { updateListeners.delete(listener) }
}

export function mobileCommand(command: string) {
  if (!port) return false
  port.postMessage(command)
  return true
}

window.addEventListener('message', event => {
  if (!event.isTrusted || event.source !== null || event.data !== 'nova-sync-port' || event.ports.length !== 1) return
  port?.close()
  port = event.ports[0]
  port.onmessage = event => {
    try {
      const { id, packet, event: type, data } = JSON.parse(event.data)
      if (typeof type === 'string') {
        const message = { event: type, data }
        if (type === 'update-status' || type === 'update-notification-permission' ||
          type === 'open-updates' && updateListeners.size === 0) updatesByEvent.set(type, message)
        updateListeners.forEach(listener => listener(message))
        return
      }
      pending.get(id)?.(typeof packet === 'string' ? packet : undefined)
    } catch { /* Invalid native reply. */ }
  }
  const ready = { event: 'platform-ready' }
  updatesByEvent.set(ready.event, ready)
  updateListeners.forEach(listener => listener(ready))
})

const encode = (value: Uint8Array) => {
  let binary = ''
  for (let i = 0; i < value.length; i += 8192) binary += String.fromCharCode(...value.subarray(i, i + 8192))
  return btoa(binary)
}
const decode = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const utf8 = new TextEncoder()
export function parsePairing(code: string): Pairing | null {
  const match = code.trim().match(/^nova1:([0-9.]+):45841:([A-Za-z0-9_-]{43})$/)
  if (!match) return null
  const numbers = match[1].split('.').map(Number)
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(match[1]) || numbers.some(x => x > 255)) return null
  const [a, b] = numbers
  if (a !== 10 && !(a === 192 && b === 168) && !(a === 172 && b >= 16 && b <= 31)) return null
  return { host: numbers.join('.'), secret: match[2] }
}

async function exchange(pairing: Pairing, records: Records) {
  if (!port) throw new Error('Transport unavailable')
  const key = await crypto.subtle.importKey('raw', decode(pairing.secret), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const challenge = [...iv].map(digit => digit.toString(16).padStart(2, '0')).join('')
  const bytes = new Uint8Array(await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: utf8.encode('NOVA LAN v1 request'),
  }, key, utf8.encode(JSON.stringify({ at: Date.now(), records }))))
  const packet = new Uint8Array(12 + bytes.length)
  packet.set(iv)
  packet.set(bytes, 12)
  const data = await new Promise<string>((resolve, reject) => {
    const id = ++sequence
    const finish = (value?: string) => {
      window.clearTimeout(timer)
      pending.delete(id)
      if (value) resolve(value)
      else reject(new Error('PC unavailable'))
    }
    const timer = window.setTimeout(finish, 11500)
    pending.set(id, finish)
    port!.postMessage(JSON.stringify({ id, host: pairing.host, packet: encode(packet) }))
  })
  const reply = decode(data)
  const plain = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: reply.subarray(0, 12), additionalData: utf8.encode('NOVA LAN v1 reply ' + challenge),
  }, key, reply.subarray(12))
  const value = JSON.parse(new TextDecoder().decode(plain))
  if (value.error || !value.records) throw new Error('Sync rejected')
  return value.records as Records
}

function stored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(accountKey('nova.sync.' + key)) || 'null') ?? fallback } catch { return fallback }
}

export function useLanSync(library: SyncLibrary, update: (library: SyncLibrary) => void) {
  const [pairing, setPairing] = useState<Pairing | null>(() => stored('pairing', null))
  const [connection, setConnection] = useState<Connection>('inactive')
  const [lastSync, setLastSync] = useState(0)
  const [writer] = useState(() => stored('writer', crypto.randomUUID().replace(/-/g, '')))
  const [initial] = useState<Records>(() => {
    // A missing mobile library is a restore, never a request to delete all records.
    if (!localStorage.getItem(accountKey('nova.mobile.library'))) return {}
    try { return merge({}, stored('records', {})) } catch { return {} }
  })
  const records = useRef(initial)
  const mounted = useRef(false)
  const started = useRef(false)
  const [storageKey] = useState(() => accountKey('nova.sync.records'))
  const current = useRef(library)
  const active = useRef(pairing)
  const receive = useRef(update)
  const syncing = useRef(false)
  current.current = library
  active.current = pairing
  receive.current = update
  useEffect(() => { localStorage.setItem(accountKey('nova.sync.writer'), JSON.stringify(writer)) }, [writer])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; active.current = null }
  }, [])
  const save = useCallback((value: Records) => {
    if (!mounted.current || storageKey !== accountKey('nova.sync.records')) throw Error('Inactive library')
    if (records.current === value) return
    localStorage.setItem(storageKey, JSON.stringify(value))
    records.current = value
  }, [storageKey])
  useEffect(() => {
    const next = observe(records.current, library, writer, Date.now(), started.current)
    if (next !== records.current) {
      try { save(next) } catch { /* The sync adapter retries and reports storage errors. */ }
    }
    started.current = true
  }, [library, save, writer])

  const reconcile = useCallback(async (remote: Records) => {
    const local = observe(records.current, current.current, writer, Date.now(), true)
    save(local)
    const next = merge(local, remote)
    if (Object.keys(remote).some(key => local[key] !== next[key])) {
      const updated = apply(next, current.current)
      // Persist the materialized library before acknowledging remote versions.
      // An interrupted write must not turn a missing favorite into a tombstone.
      localStorage.setItem(accountKey('nova.mobile.library'), JSON.stringify({
        saved: updated.favorites, recent: updated.history, scores: updated.scores, taste: updated.taste
      }))
      save(next)
      current.current = updated
      receive.current(updated)
    }
    return records.current
  }, [save, writer])

  const sync = useCallback(async () => {
    const selected = active.current
    if (!selected || syncing.current) return
    syncing.current = true
    setConnection('connecting')
    try {
      save(observe(records.current, current.current, writer))
      const remote = await exchange(selected, records.current)
      if (selected !== active.current) return
      await reconcile(remote)
      setLastSync(Date.now())
      setConnection('synced')
    } catch {
      if (selected === active.current) setConnection('unavailable')
    } finally {
      syncing.current = false
      if (active.current && selected !== active.current) void sync()
    }
  }, [save, writer, reconcile])

  useEffect(() => {
    if (!pairing) return
    void sync()
    const timer = window.setInterval(sync, 15000)
    window.addEventListener('online', sync)
    window.addEventListener('focus', sync)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', sync)
      window.removeEventListener('focus', sync)
    }
  }, [pairing, sync])
  const pair = (code: string) => {
    const selected = parsePairing(code)
    if (!selected) return false
    localStorage.setItem(accountKey('nova.sync.pairing'), JSON.stringify(selected))
    active.current = selected
    setPairing(selected)
    return true
  }
  const disconnect = () => {
    active.current = null
    localStorage.removeItem(accountKey('nova.sync.pairing'))
    setPairing(null)
    setConnection('inactive')
    setLastSync(0)
  }
  return { pairing, connection, lastSync, sync, pair, disconnect }
}
