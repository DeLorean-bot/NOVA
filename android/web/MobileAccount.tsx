import { accountKey } from '../../src/accountStorage'
import { Select as GlassSelect, Switch, Glass, Button as GlassButton } from 'glisse'
import { GenreSetting } from '../../src/GenreDisplay'
import { AudiencePanel } from '../../src/AudiencePanel'
import { NovaAccount, useAccount } from '../../src/LiveCommunity'
import { AudienceSetting } from '../../src/Audience'
import { Bookmark, Camera, ChevronDown, ChevronRight, Clock3, Download, Link2, Pencil, Settings, Star, User } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getLanguage, setLanguage, type LanguageMode } from '../../src/i18n'
import { mobileCommand, subscribeMobileEvents } from './lan-sync'

type Theme = 'system' | 'light' | 'dark'
export type Account = { name: string; avatar: string; language: LanguageMode; theme: Theme; motion: boolean }
export type AccountPage = 'profile' | 'settings' | 'history' | 'ratings'
const defaultAccount: Account = { name: '', avatar: '', language: 'system', theme: 'system', motion: true }
export const mobileText = (ru: string, en: string) => getLanguage() === 'en' ? en : ru
const accountName = (account: Account) => account.name || mobileText('Профиль', 'Profile')
const avatarPattern = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')

export function readMobileAccount(): Account {
  try {
    const saved = JSON.parse(localStorage.getItem(accountKey('nova.mobile.account')) || '{}')
    return {
      name: typeof saved.name === 'string' ? saved.name.slice(0, 40) : '',
      avatar: typeof saved.avatar === 'string' && saved.avatar.length <= 420000 && avatarPattern.test(saved.avatar) ? saved.avatar : '',
      language: saved.language === 'en' || saved.language === 'ru' ? saved.language : 'system',
      theme: saved.theme === 'light' || saved.theme === 'dark' ? saved.theme : 'system',
      motion: saved.motion !== false,
    }
  } catch { return defaultAccount }
}

export function applyMobileAccount(account: Account) {
  const resolvedLanguage = account.language === 'system' ? (/^en\b/i.test(navigator.language) ? 'en' : 'ru') : account.language
  const resolvedTheme = account.theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : account.theme
  setLanguage(resolvedLanguage)
  document.documentElement.dataset.mobileTheme = resolvedTheme
  document.documentElement.dataset.theme = resolvedTheme
  const motion = account.motion ? 'on' : 'off'
  if (document.documentElement.dataset.motion !== motion) {
    document.documentElement.dataset.motion = motion
    window.dispatchEvent(new Event('kadr:motion-change'))
  }
  mobileCommand('theme-' + account.theme)
}

export function useMobileAccount() {
  const [account, setAccount] = useState(readMobileAccount)
  useEffect(() => {
    try { localStorage.setItem(accountKey('nova.mobile.account'), JSON.stringify(account)) } catch { /* Storage is unavailable. */ }
    const update = () => applyMobileAccount(account)
    update()
    systemTheme.addEventListener('change', update)
    return () => systemTheme.removeEventListener('change', update)
  }, [account])
  useEffect(() => subscribeMobileEvents(({ event, data }) => {
    if (event === 'platform-ready') mobileCommand('theme-' + readMobileAccount().theme)
    if (event !== 'profile-avatar' || !data || typeof data !== 'object') return
    const avatar = (data as { value?: string }).value
    if (typeof avatar === 'string' && avatar.length <= 420000 && avatarPattern.test(avatar)) {
      setAccount(previous => ({ ...previous, avatar }))
    }
  }), [])
  return { account, patchAccount: (changes: Partial<Account>) => setAccount(previous => ({ ...previous, ...changes })) }
}

function Avatar({ account }: { account: Account }) {
  return <span className="mobile-avatar" aria-hidden="true">
    {account.avatar ? <img src={account.avatar} alt=""/> : <User/>}
  </span>
}

export function AccountMenu({ account, open, historyCount, ratingsCount }: { account: Account; historyCount: number; ratingsCount: number; open: (page: AccountPage) => void }) {
  const details = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (details.current?.open && !details.current.contains(event.target as Node)) details.current.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  const items = [

    { page: 'history', title: mobileText('История просмотров', 'Watch history'), icon: Clock3, count: historyCount },
    { page: 'ratings', title: mobileText('Мои оценки', 'My ratings'), icon: Star, count: ratingsCount },
    { page: 'settings', title: mobileText('Настройки', 'Settings'), icon: Settings, count: 0 },
  ] as const
  const select = (page: AccountPage) => {
    if (details.current) details.current.open = false
    open(page)
  }
  return <details className="mobile-account" ref={details} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
  }} onKeyDown={event => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }
  }}>
    <summary className="mobile-account-trigger" aria-label={mobileText('Меню профиля', 'Profile menu')}>
      <Avatar account={account}/><span>{accountName(account)}</span><ChevronDown size={14} aria-hidden="true"/>
    </summary>
    <Glass role="navigation" className="mobile-account-menu" aria-label={mobileText('Профиль', 'Profile')}>
      <button className="account-identity" aria-label={mobileText('Мой профиль', 'My profile')} onClick={() => select('profile')}>
        <Avatar account={account}/>
        <span><strong>{account.name || mobileText('Мой профиль', 'My profile')}</strong>
          {account.name && <small>{mobileText('Мой профиль', 'My profile')}</small>}
        </span>
        <ChevronRight size={16} aria-hidden="true"/>
      </button>
      <hr/>
      {items.map(({ page, title, icon: Icon, count }) => <button key={page} onClick={() => select(page)}>
        <Icon size={19} aria-hidden="true"/>{title}
        {count > 0 && <small>{count}</small>}
      </button>)}
    </Glass>
  </details>
}

function AccountRow({ title, icon, onClick }: { title: string; icon: ReactNode; onClick: () => void }) {
  return <button className="account-row" onClick={onClick}>{icon}<span>{title}</span><ChevronRight size={17} aria-hidden="true"/></button>
}

export function MobileProfile({ account, change, open, summary }: {
  summary: React.ReactNode
  account: Account; change: (data: Partial<Account>) => void; open: (page: AccountPage | 'library') => void
}) {
  const [name, setName] = useState<string>()
  const [error, setError] = useState(false)
  useEffect(() => subscribeMobileEvents(({ event }) => {
    if (event === 'profile-avatar-error') setError(true)
    if (event === 'profile-avatar') setError(false)
  }), [])
  return <section className="mobile-account-page" aria-label={mobileText('Мой профиль', 'My profile')}>
    <Glass className="mobile-profile-card">
      <button className="mobile-profile-photo" aria-label={mobileText('Изменить аватарку', 'Change avatar')}
        onClick={() => { setError(false); mobileCommand('profile-pick-avatar') }}>
        <Avatar account={account}/><span><Camera size={15} aria-hidden="true"/></span>
      </button>
      {name === undefined ? <div className="mobile-profile-name"><h1>{accountName(account)}</h1>
        <GlassButton className="round" onClick={() => setName(account.name)} aria-label={mobileText('Изменить имя', 'Edit name')}><Pencil size={17}/></GlassButton>
      </div> : <form className="mobile-profile-edit" onSubmit={event => {
        event.preventDefault()
        change({ name: name.replace(/\p{Cc}/gu, '').trim() })
        setName(undefined)
      }}>
        <input aria-label={mobileText('Имя профиля', 'Profile name')} value={name} onChange={event => setName(event.target.value)} maxLength={40} autoFocus/>
        <GlassButton type="submit" variant="filled" className="primary">{mobileText('Сохранить', 'Save')}</GlassButton>
        <GlassButton className="pill" type="button" onClick={() => setName(undefined)}>{mobileText('Отмена', 'Cancel')}</GlassButton>
      </form>}
    </Glass>
    <NovaAccount/>
    {summary}
    {error && <p role="alert">{mobileText('Не удалось открыть изображение.', 'Could not open the image.')}</p>}
    <Glass className="account-rows">
      <AccountRow title={mobileText('Моя коллекция', 'My collection')} icon={<Bookmark size={19}/>} onClick={() => open('library')}/>
      <AccountRow title={mobileText('История просмотров', 'Watch history')} icon={<Clock3 size={19}/>} onClick={() => open('history')}/>
      <AccountRow title={mobileText('Мои оценки', 'My ratings')} icon={<Star size={19}/>} onClick={() => open('ratings')}/>
      <AccountRow title={mobileText('Настройки', 'Settings')} icon={<Settings size={19}/>} onClick={() => open('settings')}/>
    </Glass>
    {account.avatar && <GlassButton className="pill" onClick={() => change({ avatar: '' })}>{mobileText('Убрать аватарку', 'Remove avatar')}</GlassButton>}
  </section>
}

export function MobileSettings({ account, change, openSync, openUpdates }: {
  account: Account; change: (data: Partial<Account>) => void; openSync: () => void; openUpdates: () => void
}) {
  const user = useAccount()
  return <section className="mobile-account-page" aria-labelledby="mobile-settings-title">
    <h1 id="mobile-settings-title">{mobileText('Настройки', 'Settings')}</h1>
    <NovaAccount/>
    {user?.app_metadata.nova_admin === true && <AudiencePanel/>}
    <h2 className="account-group-heading">{mobileText('Конфиденциальность','Privacy')}</h2>
    <AudienceSetting/>
    <h2 className="account-group-heading" id="appearance-label">{mobileText('Интерфейс', 'Appearance')}</h2>
    <Glass className="account-rows" role="group" aria-labelledby="appearance-label">
      <GenreSetting mobile/>
      <div className="account-setting">
        <label htmlFor="mobile-account-language">{mobileText('Язык интерфейса', 'Interface language')}</label>
        <GlassSelect id="mobile-account-language" value={account.language} onValueChange={value => change({ language: value as LanguageMode })}
          items={[{value:'system',label:mobileText('Как в системе','System default')},{value:'ru',label:'Русский'},{value:'en',label:'English'}]}/>
      </div>
      <div className="account-setting">
        <label htmlFor="mobile-account-theme">{mobileText('Тема', 'Theme')}</label>
        <GlassSelect id="mobile-account-theme" value={account.theme} onValueChange={value => change({ theme: value as Theme })}
          items={[{value:'system',label:mobileText('Как в системе','System default')},{value:'light',label:mobileText('Светлая','Light')},{value:'dark',label:mobileText('Тёмная','Dark')}]}/>
      </div>
      <div className="account-setting">
        <span>{mobileText('Анимации интерфейса', 'Interface animations')}</span>
        <Switch aria-label={mobileText('Анимации интерфейса', 'Interface animations')}
          checked={account.motion} onCheckedChange={motion => change({ motion })}/>
      </div>
    </Glass>
    <h2 className="account-group-heading" id="app-settings-label">{mobileText('Приложение', 'App')}</h2>
    <Glass className="account-rows" role="group" aria-labelledby="app-settings-label">
      <AccountRow title={mobileText('Синхронизация', 'Device sync')} icon={<Link2 size={19}/>} onClick={openSync}/>
      <AccountRow title={mobileText('Обновления', 'Updates')} icon={<Download size={19}/>} onClick={openUpdates}/>
    </Glass>
  </section>
}
