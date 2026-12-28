import { Button as GlassButton } from 'glisse'
import { ScanLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { useLanSync } from './lan-sync'

export function SyncPage({ sync, english }: { sync: ReturnType<typeof useLanSync>; english: boolean }) {
  const text = (ru: string, en: string) => english ? en : ru
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<'camera' | 'code'>()
  const video = useRef<HTMLVideoElement>(null)
  const pair = useRef(sync.pair)
  pair.current = sync.pair

  useEffect(() => {
    if (!scanning) return
    let active = true
    let stream: MediaStream | undefined
    let timer: number | undefined
    const scan = async () => {
      try {
        const reader = (await import('jsqr')).default
        if (!active) return
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } })
        if (!active || !video.current) { stream.getTracks().forEach(track => track.stop()); return }
        video.current.srcObject = stream
        await video.current.play()
        if (!active) return
        const sample = document.createElement('canvas')
        const ctx = sample.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('Camera preview unavailable')
        timer = window.setInterval(() => {
          const frame = video.current
          if (!frame?.videoWidth || !frame.videoHeight) return
          const scale = Math.min(1, 560 / Math.max(frame.videoWidth, frame.videoHeight))
          sample.width = Math.round(frame.videoWidth * scale)
          sample.height = Math.round(frame.videoHeight * scale)
          ctx.drawImage(frame, 0, 0, sample.width, sample.height)
          const found = reader(ctx.getImageData(0, 0, sample.width, sample.height).data, sample.width, sample.height,
            { inversionAttempts: 'dontInvert' })
          if (found && pair.current(found.data)) { setScanning(false); setError(undefined) }
        }, 210)
      } catch {
        if (active) { setScanning(false); setError('camera') }
      }
    }
    void scan()
    return () => {
      active = false
      window.clearInterval(timer)
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [scanning])

  return <section className="mobile-sync" aria-labelledby="sync-title">
    <h1 id="sync-title">{text('Синхронизация', 'Device sync')}</h1>
    <strong>{text('По локальной сети','Local network')}</strong>
    {!sync.pairing ? <>
      <p>{text('На ПК открой «Настройки → Синхронизация» и покажи QR-код. Оба устройства должны быть в одной сети.',
        'On your PC, open Settings → Device sync and show the QR code. Both devices must be on the same network.')}</p>
      {scanning ? <>
        <video ref={video} className="sync-camera" muted playsInline aria-label={text('Камера', 'Camera')}/>
        <GlassButton className="pill" onClick={() => setScanning(false)}>{text('Закрыть камеру', 'Close camera')}</GlassButton>
      </> : <GlassButton variant="filled" className="primary" onClick={() => { setError(undefined); setScanning(true) }}>
        <ScanLine size={18}/>{text('Сканировать QR-код', 'Scan QR code')}
      </GlassButton>}
      <form className="sync-code" onSubmit={event => {
        event.preventDefault()
        if (!sync.pair(code)) setError('code')
        else { setScanning(false); setError(undefined) }
      }}>
        <label htmlFor="phone-pairing-code">{text('Код привязки', 'Pairing code')}</label>
        <input id="phone-pairing-code" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={code}
          onChange={event => setCode(event.target.value)} maxLength={96}/>
        <GlassButton type="submit" className="pill" disabled={!code.trim()}>{text('Подключить', 'Connect')}</GlassButton>
      </form>
    </> : <>
      <p role="status">{sync.connection === 'connecting' ? text('Обмен данными…', 'Syncing…')
        : sync.connection === 'unavailable' ? text('ПК недоступен. NOVA повторит попытку.', 'PC unavailable. NOVA will try again.')
        : sync.lastSync ? text('Последний обмен · ', 'Last synced · ') + new Date(sync.lastSync).toLocaleTimeString()
        : text('Подключаемся к ПК…', 'Connecting to your PC…')}</p>
      <div className="detail-actions">
        <GlassButton variant="filled" className="primary" disabled={sync.connection === 'connecting'} onClick={() => void sync.sync()}>{text('Синхронизировать', 'Sync now')}</GlassButton>
        <GlassButton className="pill" onClick={() => { sync.disconnect(); setCode('') }}>{text('Отключить', 'Disconnect')}</GlassButton>
      </div>
    </>}
    {error && <p role="alert">{error === 'camera' ? text('Камера недоступна. Можно ввести код.', 'Camera unavailable. Enter the pairing code instead.')
      : text('Проверь код привязки.', 'Check the pairing code.')}</p>}
  </section>
}
