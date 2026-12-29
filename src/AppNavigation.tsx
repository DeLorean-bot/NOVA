import { Glass, Button as GlassButton } from 'glisse'
import { LiquidGlass } from './LiquidGlass'
import { Channels } from './Channels'
import { Star, Mic } from 'lucide-react'
import { getLanguage, t } from './i18n'
import { Select } from './Select'
import { announceMenu } from './menu-layer'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, Bell, Bookmark, Clock3, X, ChevronDown, ChevronRight, Moon, Search, Settings, Sun, ThumbUp } from './icons'
import { SelectionHighlight } from './SelectionHighlight'
import { PRIMARY_SECTIONS, type NavigationGroup, type Section } from './navigation-model'
import type { AppState, Movie } from './types'
import { useReducedMotion } from './kit/reduced-motion'
import { useFloatingHeader } from './useFloatingHeader'
import { MoviePoster } from './MoviePoster'
import { ProfileAvatar } from './ProfileAvatar'
import type { ThemeOrigin } from './useThemeTransition'
import monogram from './assets/nova-mark.png'
import { useNativeMenu } from './useNativeMenu'
import type { NativeMenuItem } from './types'


import { Lightbulb } from 'lucide-react'
export function AppNavigation({ state, group, navigate, search, voiceSearch, searchAnchor, settings, suggest, support, updateTitle, updateVersion, openUpdates, taste, theme, details, readNotices, editProfile, history, dismissNotices, pageKey, activateTab }: {
  suggest: () => void
  support: () => void
  activateTab: (id:string)=>void; pageKey: string; dismissNotices: (ids: number[]) => void; state: AppState; group: NavigationGroup | null; instant: boolean
  navigate: (group: NavigationGroup, instant: boolean) => void
  search: () => void; voiceSearch: () => void; searchAnchor: RefObject<HTMLButtonElement | null>; settings: () => void; taste: () => void; theme: (origin: ThemeOrigin) => void; editProfile: () => void; history: () => void
  updateTitle?: string; updateVersion?: string; openUpdates: () => void
  details: (movie: Movie) => void; readNotices: (id: number) => void
}) {
  const header = useRef<HTMLElement>(null)
  useFloatingHeader(header)
  const profile = useRef<HTMLButtonElement>(null), notices = useRef<HTMLButtonElement>(null), popup = useRef<HTMLDivElement>(null)
  const otherTabs = state.active ? [] : state.tabs.filter(tab => tab.kind !== 'player')
  const [open, setOpen] = useState<'profile' | 'notices' | null>(null)
  const [menu, setMenu] = useState<'profile' | 'notices'>('profile')
  const profileItems = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const focusMenu = useRef<'first'|'last'|null>(null)
  const toggle = (value: 'profile' | 'notices', keyboard = false) => { focusMenu.current = keyboard ? 'first' : null; setMenu(value); setOpen(open === value ? null : value) }
  const id = useId()
  const notifications = useMemo(() => [...(state.activity || []), ...state.releases.filter(m => !state.activity?.some(n=>n.id===m.id && !n.noticeDismissed))]
    .filter(item => (item.available === true || item.unread) && !item.noticeDismissed)
    .sort((a, b) => noticeTimestamp(b) - noticeTimestamp(a)).slice(0,50), [state.releases,state.activity])
  const [readUpdate, setReadUpdate] = useState<string>(()=>{try{return localStorage.getItem('nova.readUpdate')||''}catch{return ''}})
  const unreadUpdate = Boolean(updateVersion && updateVersion !== readUpdate)
  const hasUnread = unreadUpdate || notifications.some(item => item.unread)
  const finish = (restore = false) => {
    const button = open === 'profile' ? profile.current : notices.current
    setOpen(null)
    if (restore) button?.focus({preventScroll:true})
  }
  const action = (fn: () => void) => { setOpen(null); fn() }
  const openUpdateNotice = () => action(() => { setReadUpdate(updateVersion || ''); try{if(updateVersion)localStorage.setItem('nova.readUpdate',updateVersion)}catch{} openUpdates() })
  const clearLabel = updateTitle ? "Очистить события" : t("Очистить все")
  const openNotice = (movie: Movie) => action(() => { readNotices(movie.id); details(movie) })
  const ratingsCount = useMemo(() => new Set([
    ...Object.values(state.scores).map(score => score.movie.id),
    ...[state.taste.liked, state.taste.disliked, state.taste.hidden].flatMap(items => items.map(movie => movie.id)),
  ]).size, [state.scores, state.taste])
  const historyCount = state.history.length
  const nativeItems: NativeMenuItem[] = menu === 'profile'
    ? [
      { value: 'profile', label: t("Мой профиль"), icon: 'User' },
      { value: 'history', label: t("История просмотров") + (historyCount ? ' · ' + historyCount : ''), icon: 'Clock3' },
      { value: 'taste', label: t("Мои оценки") + (ratingsCount ? ' · ' + ratingsCount : ''), icon: 'Star' },
      { value: 'settings', label: t("Настройки"), icon: 'Settings' },
      { value:'suggest', label:'Предложить идею', icon:'Info' },
      { value: 'support', label: t("Поддержать автора"), icon: 'ThumbUp' },
    ]
    : [...(updateTitle ? [{ value: 'update', label: updateTitle, icon: 'RotateCw' as const,
      secondary: t('Что нового'), unread: unreadUpdate }] : []), ...notifications.map<NativeMenuItem>(movie => ({
      value: `notice:${movie.id}`, label: movie.title, icon: movie.type === 'series' ? 'Tv' : 'Film', secondary: movie.noticeText || t("Можно смотреть"),
      time: notificationTime(movie.availableAt || movie.addedAt), unread: movie.unread,
      auxiliary: { value: `remove:${movie.id}`, label: t("Убрать уведомление о «{0}»", movie.title) },
    }))]
  const nativeAction = (value: string) => {
    if (value === 'profile') action(editProfile)
    else if (value === 'history') action(history)
    else if (value === 'taste') action(taste)
    else if (value === 'settings') action(settings)
    else if (value === 'suggest') action(suggest)
    else if (value === 'support') action(support)
    else if (value === 'update') openUpdateNotice()
    else if (value === 'clear') dismissNotices(notifications.map(movie => movie.id))
    else {
      const movie = notifications.find(item => value === `notice:${item.id}` || value === `remove:${item.id}`)
      if (movie && value.startsWith('remove:')) dismissNotices([movie.id])
      else if (movie) openNotice(movie)
    }
  }
  const native = useNativeMenu({
    open: Boolean(open), id, label: menu === 'profile' ? t('Моя NOVA') : t("Уведомления"),
    role: 'menu', items: nativeItems, anchor: open === 'notices' ? notices : profile,
    width: menu === 'notices' ? 356 : 268, maxHeight: 480, align: 'end', focus: focusMenu.current,
    variant: menu === 'notices' ? 'notices' : undefined, title: menu === 'notices' ? t("Уведомления") : undefined,
    empty: t("Уведомлений пока нет"),
    headerAction: menu === 'notices' && notifications.length ? { value: 'clear', label: clearLabel } : undefined,
    close: finish, action: nativeAction,
  })
  const close = (restore=false)=>{if(native.enabled)void window.kadr?.closeMenu?.(id);finish(restore)}
  useEffect(() => {
    const dispatch = (value:boolean) => window.dispatchEvent(new CustomEvent('kadr:select-open', { detail: { id, open: value } }))
    if (open) return
    const timer = setTimeout(() => dispatch(false), reduced || document.documentElement.dataset.input === 'keyboard' ? 0 : 220)
    return () => clearTimeout(timer)
  }, [open, id, reduced])
  useEffect(() => () => { window.dispatchEvent(new CustomEvent('kadr:select-open', { detail: { id, open: false } })) }, [id])
  useLayoutEffect(() => {
    if (native.enabled || !open || !popup.current) return
    const element = popup.current, trigger = open === 'profile' ? profile.current : notices.current
    if (!trigger) return
    const place = () => {
      const r = trigger.getBoundingClientRect()
      const left = Math.max(12, Math.min(r.right - element.offsetWidth, innerWidth - element.offsetWidth - 12))
      element.style.left = left + 'px'
      element.style.setProperty('--menu-anchor', (r.left + r.width / 2 - left) + 'px')
      element.style.top = `${r.bottom + 8}px`
      element.style.setProperty('--header-menu-room', `${Math.max(40, innerHeight - r.bottom - 20)}px`)
      announceMenu(id,element)
    }
    element.showPopover(); place(); if (focusMenu.current) { const items=[...element.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]; (focusMenu.current==='last'?items.at(-1):items[0])?.focus() }
    window.addEventListener('resize', place)
    return () => { window.removeEventListener('resize', place); element.hidePopover() }
  }, [open,native.enabled])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!popup.current?.contains(e.target as Node) && !profile.current?.contains(e.target as Node) && !notices.current?.contains(e.target as Node)) close() }
    const other = (e: Event) => { const detail = (e as CustomEvent).detail; if (detail.open && detail.id !== id) close() }
    const escape = (e: KeyboardEvent) => { if (e.ctrlKey && e.key.toLowerCase()==='l') { close(); return }; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) } }
    window.addEventListener('keydown', escape, true)
    document.addEventListener('pointerdown', outside, true); window.addEventListener('kadr:select-open', other)
    return () => { window.removeEventListener('keydown', escape, true); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('kadr:select-open', other) }
  }, [open, id])
  useEffect(()=>setOpen(null),[pageKey])
  const menuKeys = (value:'profile'|'notices',event:ReactKeyboardEvent<HTMLButtonElement>) => { if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();focusMenu.current=event.key==='ArrowUp'?'last':'first';if(open===value&&native.enabled){native.focus(focusMenu.current)}else if(open===value){const items=[...popup.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];(focusMenu.current==='last'?items.at(-1):items[0])?.focus()}else{setMenu(value);setOpen(value)}} }
  return <header className="app-header" ref={header} data-scrolled="false"><div className="app-header-row">
    <div className="header-navigation">
    <GlassButton className="header-brand nav-round" aria-label={t("NOVA — главная")} onClick={e => navigate('home', e.detail === 0)}><img className="nova-mark" src={monogram} alt="" /></GlassButton>
    <LiquidGlass surface="toolbar" label={t("Основная навигация")} active={group}
      tabs={(Object.entries(PRIMARY_SECTIONS) as [NavigationGroup, string][]).map(([page, label]) => ({ page, name: t(label) }))}
      select={key => {
        const view = document.querySelector<HTMLElement>('.workspace .catalog-content')
        if (group === key && !state.active && view?.scrollTop) {
          view.dispatchEvent(new Event('kadr:scroll-intent'))
          view.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })
        } else navigate(key, document.documentElement.dataset.input === 'keyboard')
      }}/>
    </div>
    <div className="header-find">
      <GlassButton ref={searchAnchor} className="header-search global-search-launch nav-round" aria-haspopup="dialog" aria-label={t("Открыть поиск")} aria-description={t("Поиск · Ctrl L")} onClick={search}>
        <Search size={18} className="header-search-icon" aria-hidden="true"/>
        <span className="header-search-label">{t("Поиск фильмов и сериалов")}</span>
        <kbd aria-hidden="true">Ctrl L</kbd>
      </GlassButton>
      <GlassButton className="header-voice nav-round" aria-haspopup="dialog" aria-label={t("Голосовой поиск")} onClick={voiceSearch}><Mic size={18} aria-hidden="true"/></GlassButton>
    </div>
    <div className="header-actions">
      {otherTabs.length>0&&<Select label={t("Открытые плееры")} className="header-players" value="" onChange={value=>{if(value)activateTab(value)}} options={[{value:'',label:t("Открытые плееры")},...otherTabs.map(tab=>({value:tab.id,label:tab.title}))]}/>}
      <GlassButton className="nav-round" ref={notices} aria-label={t("Уведомления")}  aria-haspopup="menu" aria-expanded={open === 'notices'} aria-controls={open==='notices'&&!native.enabled?id:undefined} onClick={event => toggle('notices',event.detail===0)} onKeyDown={event=>menuKeys('notices',event)}><Bell size={18} className="header-bell-icon"/>{hasUnread && <span className="header-notice-dot" />}</GlassButton>
      <GlassButton className="nav-round header-theme" aria-label={state.theme === 'dark' ? t("Светлая тема") : t("Тёмная тема")}  onClick={event => { const r = event.currentTarget.getBoundingClientRect(); theme({x:r.x+r.width/2,y:r.y+r.height/2}) }}><span className="theme-symbol"><span data-active={state.theme === 'dark'}><Sun size={19}/></span><span data-active={state.theme === 'light'}><Moon size={19}/></span></span></GlassButton>
      <GlassButton className="header-profile nav-pill" ref={profile} aria-haspopup="menu" aria-expanded={open === 'profile'} aria-label={t(state.profile.name)} aria-controls={open==='profile'&&!native.enabled?id:undefined} onClick={event => toggle('profile',event.detail===0)} onKeyDown={event=>menuKeys('profile',event)}><ProfileAvatar profile={state.profile}/><span className="profile-label">{t(state.profile.name)}</span><ChevronDown size={12} className="header-profile-chevron"/></GlassButton>
    </div>
    </div>
    {!native.enabled&&createPortal(<div className={`header-menu ${menu === 'notices' ? 'header-notices' : ''}`} id={id} ref={popup} popover="manual" role="menu" aria-label={menu === 'profile' ? t('Моя NOVA') : t("Уведомления")} onKeyDown={e => {
      const buttons = [...(popup.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])], index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) }
      if (e.key === 'Tab') { (open === 'profile' ? profile.current : notices.current)?.focus(); close() }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) { e.preventDefault(); buttons[e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus() }
    }}>
      <Glass className="header-menu-surface" aria-hidden="true"/>
      <div className="header-menu-visual"><div className="header-menu-content" ref={profileItems}>
      {open === 'profile' && <SelectionHighlight container={profileItems} axis="horizontal" value={null} className="header-menu-indicator"/>}
      {menu === 'profile' ? <>
        <button role="menuitem" data-selection-key="profile" className="profile-menu-heading" aria-label={t("Мой профиль")} onClick={() => action(editProfile)}>
          <ProfileAvatar profile={state.profile}/>
          <span><strong>{t(state.profile.name)}</strong><small>{t("Мой профиль")}</small></span>
          <ChevronRight size={16}/>
        </button>
        <div className="header-menu-divider" role="separator"/>
        <button role="menuitem" data-selection-key="Clock3" data-icon="Clock3" onClick={() => action(history)}><Clock3 size={18}/><span>{t("История просмотров")}</span>{historyCount > 0 && <small>{historyCount}</small>}</button>
        <button role="menuitem" data-selection-key="Star" data-icon="Star" onClick={() => action(taste)}><Star size={18}/><span>{t("Мои оценки")}</span>{ratingsCount > 0 && <small>{ratingsCount}</small>}</button>
        <div className="header-menu-divider" role="separator"/>
        <button role="menuitem" data-selection-key="Settings" data-icon="Settings" onClick={() => action(settings)}><Settings size={18}/><span>{t("Настройки")}</span></button>
        <button role="menuitem" data-selection-key="idea" onClick={() => action(suggest)}><Lightbulb size={18}/><span>Предложить идею</span></button>
        <button role="menuitem" data-selection-key="ThumbUp" data-icon="ThumbUp" onClick={() => action(support)}><ThumbUp size={18}/><span>{t("Поддержать автора")}</span></button>
      </> : <>
        <div className="header-menu-title">
          <strong>{t("Уведомления")}</strong>
          {notifications.length > 0 && <button className="notice-clear" role="menuitem" onClick={() => { notices.current?.focus({preventScroll:true}); dismissNotices(notifications.map(movie => movie.id)) }}>{clearLabel}</button>}
        </div>
        {updateTitle || notifications.length ? <div className="notice-list">
          {updateTitle && <div className="notice-menu-row">
            <button className="notice-menu-item" role="menuitem" onClick={openUpdateNotice}>
              <span className="notice-art notice-download"><ArrowDown size={18} aria-hidden="true"/></span>
              <span><strong>{updateTitle}</strong><small>{t('Что нового')}</small></span>
              {unreadUpdate && <i className="notice-unread" aria-hidden="true"/>}
            </button>
          </div>}
          {notifications.map((movie, index) => <div className="notice-menu-row" key={movie.id}>
            <button className="notice-menu-item" role="menuitem" onClick={() => openNotice(movie)}>
              <span className="notice-art">{movie.poster ? <MoviePoster movie={movie} decorative/> : <Bell size={16}/>}</span>
              <span>
                <strong>{movie.title}</strong>
                <small>{movie.noticeText || t("Можно смотреть")}{notificationTime(movie.availableAt || movie.addedAt) && <> · <time>{notificationTime(movie.availableAt || movie.addedAt)}</time></>}</small>
              </span>
              {movie.unread && <i className="notice-unread" aria-hidden="true"/>}
            </button>
            <button className="notice-remove" role="menuitem" aria-label={t("Убрать уведомление о «{0}»", movie.title)} onClick={event => {
              const row = event.currentTarget.closest('.notice-menu-row')
              if (document.activeElement === event.currentTarget) {
                const neighbor = index === notifications.length - 1 ? row?.previousElementSibling : row?.nextElementSibling
                const next = neighbor?.querySelector<HTMLButtonElement>('.notice-menu-item') ?? notices.current
                next?.focus({preventScroll:true})
              }
              dismissNotices([movie.id])
            }}><X size={14}/></button>
          </div>)}
        </div> : <p className="header-menu-empty" role="status"><Bell size={24}/>{t("Уведомлений пока нет")}</p>}

      </>}
    </div></div></div>, document.body)}
  </header>
}

function SectionOutline({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null)
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    const line = ref.current!
    const group = line.parentElement!
    const selected = group.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
    if (!selected) return
    let lastTarget = ''
    const place = (animate: boolean) => {
      const width = selected.offsetWidth
      if (!width) return
      const target = `translate(${selected.offsetLeft}px,${selected.offsetTop}px) scaleX(${width / 120})`
      if (lastTarget === target) return
      lastTarget = target
      const style = getComputedStyle(line)
      const from = line.style.transform && animate && !reduced ? {
        transform: style.transform, strokeDasharray: style.strokeDasharray, strokeDashoffset: style.strokeDashoffset
      } : null
      line.getAnimations().forEach(animation => animation.cancel())
      line.style.transform = target
      if (!from) return
      // Retract before travelling so the vertical ends never cross a label.
      const flat = { strokeDasharray:'62px 100px', strokeDashoffset:'-19px' }
      line.animate([
        { ...from, easing:'ease-out' },
        { ...flat, transform:from.transform, offset:.23, easing:'cubic-bezier(.35,0,.2,1)' },
        { ...flat, transform:target, offset:.77, easing:'ease-in-out' },
        { transform:target, strokeDasharray:'100px 100px', strokeDashoffset:'0px' },
      ], 460)
    }
    place(true)
    const resize = new ResizeObserver(() => place(false))
    resize.observe(group)
    group.querySelectorAll('button').forEach(button => resize.observe(button))
    return () => resize.disconnect()
  }, [value, reduced])
  return <svg ref={ref} aria-hidden="true" className="library-outline" viewBox="0 0 120 36" preserveAspectRatio="none">
    <path pathLength="100" d="M1 14 V23 Q1 35 13 35 H107 Q119 35 119 23 V14" vectorEffect="non-scaling-stroke"/>
  </svg>
}

function CatalogChoices({className, items, value, indicator, onValueChange, 'aria-label': label}: {
  className: string
  indicator?: boolean
  items: {value: string; label: ReactNode}[]
  value: string
  onValueChange: (next: string) => void
  'aria-label': string
}) {
  return <div className={`catalog-choices ${className}`} role="group" aria-label={label}
    onKeyDown={event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
      const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
      const current = buttons.indexOf(event.target as HTMLButtonElement)
      if (current < 0) return
      event.preventDefault()
      event.stopPropagation()
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
      buttons[next].focus()
      buttons[next].click()
    }}>
    {items.map(item => <button type="button" key={item.value} aria-pressed={item.value === value}
      onClick={() => { if (value !== item.value) onValueChange(item.value) }}>{item.label}</button>)}
    {indicator && <SectionOutline value={value}/>}
  </div>
}

export function SectionNavigation({ section, navigate, taste, instant }: { section: Section; navigate: (section: Section, instant: boolean) => void; taste: () => void; instant: boolean }) {
  const items: [Section, string][] = section === 'favorites' || section === 'history' ? [['favorites',t("Коллекция")],['history',t("Недавнее")]] : section === 'search' ? [['search',t("Поиск")],['trending',t("В тренде")],['new',t("Новинки")],['films',t("Фильмы")],['series',t("Сериалы")]] : [['trending',t("В тренде")],['new',t("Новинки")],['films',t("Фильмы")],['series',t("Сериалы")]]
  return <div className="section-navigation-row"><CatalogChoices className="nova-sections"
    indicator
    aria-label={section === 'favorites' || section === 'history' ? t("Разделы медиатеки") : t("Разделы каталога")}
    items={items.map(([value,label]) => ({value,label:
      value === 'favorites' ? <><Bookmark size={16}/>{label}</> :
      value === 'history' ? <><Clock3 size={16}/>{label}</> : label
    }))} value={section}
    onValueChange={value => navigate(value as Section, document.documentElement.dataset.input === 'keyboard')}/>
    {section === 'favorites' || section === 'history' ? <><Channels/><GlassButton className="section-extra" data-icon="Star" onClick={taste}><Star size={16} />{t("Мои оценки")}</GlassButton></> : null}</div>
}

export function PremiereNavigation({ value, change, count, instant }: { value: 'calendar' | 'following'; change: (value: 'calendar' | 'following', instant: boolean) => void; count: number; instant: boolean }) {
  return <CatalogChoices className="nova-premieres" indicator aria-label={t("Премьеры и отслеживание")}
    value={value} items={[{value:'calendar',label:t("Премьеры")},{value:'following',label:t("Отслеживаю") + (count ? ' · ' + count : '')}]}
    onValueChange={next => change(next === 'calendar' ? 'calendar' : 'following', document.documentElement.dataset.input === 'keyboard')}/>
}

export function FormatTabs({ value, change }: { value: 'all'|'films'|'series'; change: (value: 'all'|'films'|'series', instant: boolean) => void; instant: boolean }) {
  return <CatalogChoices className="nova-formats" aria-label={t("Формат")} value={value}
    items={[{value:'all',label:t("Всё")},{value:'films',label:t("Фильмы")},{value:'series',label:t("Сериалы")}]}
    onValueChange={next => change(next as typeof value, document.documentElement.dataset.input === 'keyboard')}/>
}

export type CatalogLayout = 'list' | 'grid'
export function CatalogLayoutToggle({ value, change }: { value: CatalogLayout; change: (value: CatalogLayout) => void }) {
  return <CatalogChoices className="nova-layout" aria-label={t('Вид каталога')} value={value}
    items={(['list','grid'] as const).map(mode => ({
      value: mode, label: <span role="img" aria-label={t(mode === 'list' ? 'Списком' : 'Карточками')} className={`catalog-layout-icon ${mode}`}/>
    }))} onValueChange={next => change(next === 'list' ? 'list' : 'grid')}/>
}

export function PageFrame({ title, parent, back, children }: { title: string; parent: string; back: () => void; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { root.current?.scrollTo({top:0}); root.current?.querySelector<HTMLElement>('[data-page-heading],h1,h2')?.focus({preventScroll:true}) }, [title])
  return <main className="page-frame" ref={root}><div className="page-breadcrumbs"><GlassButton className="page-back" onClick={back} aria-label={t("Назад")}><ChevronRight size={16}/><span>{t("Назад")}</span></GlassButton>{parent && <span>{parent}</span>}</div>{children}</main>
}

function noticeTimestamp(notice: { availableAt?: string; addedAt: string }) {
  return Date.parse(notice.availableAt || notice.addedAt) || 0
}

const noticeFormats = Object.fromEntries(['ru', 'en'].map(locale => [locale, {
  relativeTime: new Intl.RelativeTimeFormat(locale, { numeric: 'always' }),
  noticeDate: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
}]))
function notificationTime(value: string) {
  const { relativeTime, noticeDate } = noticeFormats[getLanguage()]
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return ''
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000))
  if (minutes < 1) return t("только что")
  if (minutes < 60) return relativeTime.format(-minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return relativeTime.format(-hours, 'hour')
  const days = Math.floor(hours / 24)
  return days < 7 ? relativeTime.format(-days, 'day') : noticeDate.format(timestamp)
}
