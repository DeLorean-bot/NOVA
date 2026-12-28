import { Button as GlassButton } from 'glisse'
import { useEffect, useState } from 'react'
import { getLanguage } from './i18n'
import { Select } from './Select'

export function LanSyncSettings() {
  const api = window.kadr!
  const en = getLanguage() === 'en'
  const text = (ru: string, english: string) => en ? english : ru
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.lanSyncStatus>>>()
  const [host, setHost] = useState('')
  const [invite, setInvite] = useState<{ code: string; qr: string }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let active = true
    const refresh = () => api.lanSyncStatus().then(value => {
      if (!active) return
      setStatus(value)
      setHost(previous => value.addresses.includes(previous) ? previous : value.host || value.addresses[0] || '')
    }).catch(() => { if (active) setError(true) })
    void refresh()
    const interval = window.setInterval(refresh, 3000)
    return () => { active = false; window.clearInterval(interval) }
  }, [api])
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(false); setCopied(false)
    try { await action(); setStatus(await api.lanSyncStatus()) }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  return <section className="settings-panel" aria-labelledby="lan-sync-title">
    <h2 id="lan-sync-title">{text('Синхронизация', 'Device sync')}</h2>
    <strong>{text('По локальной сети','Local network')}</strong>
    <p>{text('Подключи ПК и телефон к одной сети. На телефоне открой «Профиль → Настройки → Синхронизация».', 'Connect both devices to the same network. On your phone, open Profile → Settings → Device sync.')}</p>
    {status && <p role="status">{status.lastSync
      ? text('Последний обмен · ', 'Last synced · ') + new Date(status.lastSync).toLocaleTimeString()
      : status.enabled ? text('Ожидаем телефон', 'Waiting for your phone')
      : status.addresses.length ? text('Устройства не подключены', 'No devices paired')
      : text('Подключи ПК к локальной сети', 'Connect this PC to a local network')}</p>}
    {!!status && status.addresses.length > 1 && <div className="setting-row lan-sync-network">
      <span>{text('Сетевой адрес ПК', 'PC network address')}</span>
      <Select label={text('Сетевой адрес ПК', 'PC network address')} value={host}
        options={status.addresses.map(value => ({ value, label: value }))}
        onChange={value => { setHost(value); setInvite(undefined) }}/>
    </div>}
    <div className="lan-sync-actions">
      <GlassButton variant="filled" className="primary-button" disabled={busy || !host} onClick={() => void run(async () => setInvite(await api.lanSyncInvite(host)))}>
        {text('Показать QR-код', 'Show QR code')}
      </GlassButton>
      {status?.enabled && <GlassButton className="quiet-button" disabled={busy} onClick={() => void run(async () => {
        await api.lanSyncDisconnect(); setInvite(undefined)
      })}>{text('Отключить', 'Disconnect')}</GlassButton>}
    </div>
    {invite && <div className="lan-sync-invite">
      <img src={invite.qr} width={190} height={190} alt={text('QR-код привязки телефона', 'Phone pairing QR code')}/>
      <GlassButton className="quiet-button" onClick={() => void run(async () => {
        await api.lanSyncCopy(invite.code); setCopied(true)
      })}>{copied ? text('Код скопирован', 'Code copied') : text('Скопировать код', 'Copy pairing code')}</GlassButton>
    </div>}
    {error && <p role="alert">{text('Синхронизация недоступна. Проверь подключение к локальной сети.', 'Device sync is unavailable. Check the local network connection.')}</p>}
  </section>
}
