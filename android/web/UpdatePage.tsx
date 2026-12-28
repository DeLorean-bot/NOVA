import { Button as GlassButton } from 'glisse'
import { useEffect, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { subscribeMobileEvents, mobileCommand } from './lan-sync'

type UpdatePhase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'incompatible' | 'error'
const phases: UpdatePhase[] = ['idle', 'checking', 'current', 'available', 'downloading', 'ready', 'incompatible', 'error']
type UpdateStatus = { phase: UpdatePhase; version?: string; progress?: number }

export function useAndroidUpdates(open: () => void) {
  const [status, setStatus] = useState<UpdateStatus>({ phase: 'idle' })
  const [notices, setNotices] = useState<boolean>()
  const [installError, setInstallError] = useState(false)
  useEffect(() => subscribeMobileEvents(message => {
    if (message.event === 'open-updates') open()
    if (message.event === 'update-install-error') setInstallError(true)
    if (message.event === 'update-status' && message.data && typeof message.data === 'object') {
      const candidate = message.data as UpdateStatus
      if (phases.includes(candidate.phase)) setStatus(candidate)
    }
    if (message.event === 'update-notification-permission' && message.data && typeof message.data === 'object') {
      setNotices((message.data as { enabled?: boolean }).enabled === true)
    }
  }), [open])
  const check = () => { setInstallError(false); mobileCommand('update-check') }
  const install = () => { setInstallError(false); mobileCommand('update-install') }
  return { status, notices, installError, check, install }
}

export function UpdatePage({ updates, english }: { updates: ReturnType<typeof useAndroidUpdates>; english: boolean }) {
  const text = (ru: string, en: string) => english ? en : ru
  const { phase, version, progress } = updates.status
  const messages = {
    idle: text('NOVA проверяет обновления автоматически.', 'NOVA checks for updates automatically.'),
    checking: text('Проверяем обновления…', 'Checking for updates…'),
    current: text('Новых обновлений нет.', 'No new updates.'),
    available: text('Доступно обновление NOVA', 'An update to NOVA is available'),
    downloading: text('Скачиваем NOVA', 'Downloading NOVA'),
    ready: text('Готово к установке · NOVA', 'Ready to install · NOVA'),
    incompatible: text('У обновления другая подпись.', 'The update uses a different signing key.'),
    error: text('Не удалось получить обновление.', 'Could not get the update.'),
  }
  const loading = phase === 'checking' || phase === 'downloading'
  return <section className="mobile-sync" aria-labelledby="updates-title">
    <h1 id="updates-title">{text('Обновления', 'Updates')}</h1>
    <p role="status">{messages[phase]}{version && ['available', 'downloading', 'ready'].includes(phase) && ' ' + version}</p>
    {phase === 'downloading' && <progress className="mobile-update-progress" max={100} value={progress}
      aria-label={text('Загрузка обновления', 'Update download')}/>}
    <div className="detail-actions">
      {phase === 'ready'
        ? <GlassButton variant="filled" className="primary" onClick={updates.install}><Download size={18}/>{text('Установить', 'Install')}</GlassButton>
        : <GlassButton variant="filled" className="primary" disabled={loading} onClick={updates.check}>
          <RefreshCw size={17}/>{phase === 'available' ? text('Скачать', 'Download') : text('Проверить обновления', 'Check for updates')}
        </GlassButton>}
      {updates.notices === false && <GlassButton className="pill" onClick={() => mobileCommand('update-notifications')}>
        {text('Включить уведомления', 'Enable notifications')}
      </GlassButton>}
    </div>
    {updates.installError && <p role="alert">{text('Не удалось открыть установщик Android.', 'Could not open the Android installer.')}</p>}
  </section>
}
