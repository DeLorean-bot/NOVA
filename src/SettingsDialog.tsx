import { GenreSetting } from './GenreDisplay'
import { AudiencePanel } from './AudiencePanel'
import { NovaAccount, useAccount } from './LiveCommunity'
import { AudienceSetting } from './Audience'
import { t, type LanguageMode } from './i18n'
import { Select } from './Select'
import { version } from '../package.json'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { GlassToggle } from './GlassToggle'
import { Keyboard, Palette, RotateCw, TrendingUp } from './icons'
import type { AppState, UpdateStatus } from './types'
import { CommunitySettings } from './CommunitySettings'
import { LanSyncSettings } from './LanSyncSettings'
import { Link2, UserRound, ChartNoAxesCombined } from 'lucide-react'
import brand from './assets/nova-mark.png'
import './settings.css'

type SettingsSection = 'account' | 'admin' | 'interface' | 'community' | 'updates' | 'shortcuts' | 'sync'

export default function SettingsDialog({ state, changeMotion, changeBackground, languageMode, changeLanguage, update, updateFocus, communityFocus, changeCommunity }: {
  state: AppState
  changeMotion: (value: boolean) => void
  changeBackground: (value: boolean) => void
  languageMode: LanguageMode
  changeLanguage: (language: LanguageMode) => Promise<void>
  update: UpdateStatus
  updateFocus: number
  communityFocus: number
  changeCommunity: (value: boolean) => Promise<void>
}) {
  const user = useAccount()
  const admin = user?.app_metadata.nova_admin === true
  const heading = useRef<HTMLHeadingElement>(null)
  const updatesHeading = useRef<HTMLHeadingElement>(null)
  const suggested = communityFocus ? 'community' : updateFocus ? 'updates' : 'interface'
  const [section, selectSection] = useState<SettingsSection>(suggested)
  useEffect(() => {
    selectSection(suggested)
    if (suggested === 'interface') heading.current?.focus({ preventScroll: true })
  }, [suggested, communityFocus, updateFocus])
  useEffect(() => {
    if (updateFocus && section === 'updates') updatesHeading.current?.focus({ preventScroll: true })
  }, [section, updateFocus])

  useEffect(() => { if (!admin && section === 'admin') selectSection('account') }, [admin,section])
  const sections = [
    { id: 'account' as const, label: t('Аккаунт'), icon: UserRound },
    ...(admin ? [{ id: 'admin' as const, label: t('Аудитория'), icon: ChartNoAxesCombined }] : []),
    { id: 'interface' as const, label: t('Интерфейс'), icon: Palette },
    ...(state.community?.configured ? [{ id: 'community' as const, label: t('Оценки сообщества'), icon: TrendingUp }] : []),
    ...(window.kadr ? [{ id: 'sync' as const, label: t('Синхронизация'), icon: Link2 }, { id: 'updates' as const, label: t('Обновления'), icon: RotateCw }] : []),
    { id: 'shortcuts' as const, label: t('Горячие клавиши'), icon: Keyboard },
  ]

  return <section className="settings-page" aria-labelledby="settings-title">
    <header className="settings-heading"><h1 ref={heading} id="settings-title" tabIndex={-1}>{t('Настройки')}</h1></header>
    <div className="settings-grid">
      <nav className="settings-sections" aria-label={t('Разделы настроек')}>
        {sections.map(({ id, label, icon: Icon }) => <button key={id} type="button" data-section={id} aria-pressed={section === id} onClick={() => selectSection(id)}><Icon size={18}/><span>{label}</span></button>)}
      </nav>
      <div className="settings-panels">
        {section === 'account' && <section className="settings-panel">
          <h2>{t('Аккаунт')}</h2>
          <NovaAccount/>
          <h2 className="privacy-title">{t('Конфиденциальность')}</h2>
          <AudienceSetting/>
        </section>}
        {section === 'admin' && admin && <AudiencePanel/>}
        {section === 'interface' && <section className="settings-panel" aria-labelledby="settings-interface-title">
          <h2 id="settings-interface-title">{t('Интерфейс')}</h2>
          <GenreSetting/>
          <div className="setting-row"><div className="setting-copy"><h3>{t('Язык интерфейса')}</h3></div>
            <Select label={t('Язык интерфейса')} value={languageMode} options={[{ value: 'system', label: t('Язык системы') }, { value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }]} onChange={value => void changeLanguage(value === 'ru' || value === 'en' ? value : 'system')}/>
          </div>
          <div className="setting-row"><div className="setting-copy"><h3>{t('Анимации интерфейса')}</h3></div><GlassToggle label={t('Анимации интерфейса')} checked={state.motion} change={changeMotion}/></div>
          <div className="setting-row"><div className="setting-copy"><h3>{t('Фон профиля')}</h3><p>{t('Размытая аватарка в баннере')}</p></div><GlassToggle label={t('Фон профиля')} checked={state.glassBackground} change={changeBackground}/></div>
        </section>}
        {section === 'community' && state.community?.configured && <CommunitySettings preferences={state.community} focus={communityFocus} onChange={changeCommunity}/>}
        {section === 'sync' && window.kadr && <LanSyncSettings/>}
        {section === 'updates' && window.kadr && <UpdatePanel update={update} heading={updatesHeading}/>}
        {section === 'shortcuts' && <section className="settings-panel" aria-labelledby="settings-shortcuts-title">
          <h2 id="settings-shortcuts-title">{t('Горячие клавиши')}</h2>
          <dl className="shortcut-list"><div><dt>{t('Поиск')}</dt><dd><kbd>Ctrl</kbd><kbd>L</kbd></dd></div><div><dt>{t('Полный экран приложения')}</dt><dd><kbd>F11</kbd></dd></div><div><dt>{t('Полный экран плеера')}</dt><dd><kbd>F</kbd></dd></div><div><dt>{t('Назад / закрыть')}</dt><dd><kbd>Esc</kbd></dd></div></dl>
        </section>}
      </div>
    </div>
  </section>
}

function UpdatePanel({ update, heading }: { update: UpdateStatus; heading: RefObject<HTMLHeadingElement | null> }) {
  const [actionFailed, setActionFailed] = useState(false)
  const status = update.phase
  const notesVersion = 'version' in update ? update.version : version
  const [notes, setNotes] = useState<{version: string; text: string | null}>()
  useEffect(() => {
    let active = true
    window.kadr?.updateNotes(notesVersion).then(text => {
      if (active) setNotes({version:notesVersion,text})
    }).catch(() => { if (active) setNotes({version:notesVersion,text:null}) })
    return () => { active = false }
  }, [notesVersion])
  const noteText = notes?.version === notesVersion ? notes.text : null
  const label = status === 'checking' ? t('Проверяем обновления…')
    : status === 'downloading' ? t('Загружаем NOVA {0}', update.version)
    : status === 'ready' ? t('NOVA {0} готова к установке', update.version)
    : status === 'installing' ? t('Устанавливаем NOVA {0}…', update.version)
    : status === 'external' ? t('Доступна версия {0}', update.version)
    : status === 'error' ? t('Не удалось загрузить обновление.')
    : status === 'current' ? t('Установлена последняя версия.')
    : ''
  const action = status === 'external' ? t('Открыть релиз')
    : status === 'ready' ? t('Обновить и перезапустить')
    : ['downloading', 'installing', 'checking'].includes(status) ? null
    : t('Проверить обновления')
  return <section className="settings-panel" aria-labelledby="settings-update-title">
    <h2 id="settings-update-title" ref={heading} tabIndex={-1}>{t('Обновления')}</h2>
    <div className="settings-version"><img className="nova-mark" src={brand} alt=""/><span><strong>NOVA</strong><small>{t('Версия')} {version}</small></span></div>
    <div className="settings-update-status" data-phase={status}>
      {label && <p role="status">{label}</p>}
      {status === 'downloading' && <div className="update-progress">
        <progress max={100} value={update.progress ?? undefined} aria-label={t('Загрузка обновления')}/>
        {update.progress !== null && <span aria-hidden="true">{update.progress}%</span>}
      </div>}
      {action && <button className={status === 'ready' ? 'primary-button' : 'quiet-button'} onClick={async () => {
        setActionFailed(false)
        try {
          if (status === 'ready' || status === 'external') await window.kadr!.applyUpdate()
          else await window.kadr!.checkUpdate()
        } catch { setActionFailed(true) }
      }}>{action}</button>}
    </div>
    <section className="settings-release-notes" aria-labelledby="release-notes-title">
      <h3 id="release-notes-title">{t('Что нового')} · {notesVersion}</h3>
      {noteText && <div className="settings-release-text">{noteText.replace(/^#+\s+.*(?:\r?\n|$)/, '').trim()}</div>}
      <button type="button" className="quiet-button" onClick={()=>void window.kadr?.navigate('external-url',
        'https://github.com/DeLorean-bot/NOVA/releases/tag/v' + encodeURIComponent(notesVersion)
      )}>{t('Открыть релиз')}</button>
    </section>
    {actionFailed && <p role="alert">{t('Не удалось выполнить действие')}</p>}
  </section>
}
