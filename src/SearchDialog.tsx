import { resumeCaption, ResumeLine } from './ResumeShelf'
import { getLanguage, t } from './i18n'
import { Mic } from 'lucide-react'
import { useVoiceSearch } from './useVoiceSearch'
import { useDialogDismiss } from './useDialogDismiss'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { ArrowRight, Check, ChevronDown, ExternalLink, Film, Search, Tv, X } from './icons'
import type { Movie, SearchPhase } from './types'
import { MoviePoster } from './MoviePoster'
import { isExternalTitleQuery } from './search'
import { SearchProgress } from './SearchProgress'

type Format = 'all' | 'films' | 'series'
const formats: { value: Format; label: string }[] = [{ value: 'all', label: 'Фильмы и сериалы' }, { value: 'films', label: 'Фильмы' }, { value: 'series', label: 'Сериалы' }]

export function SearchDialog({ anchor, voiceOnOpen, query, change, movies, busy, phase, error, close, choose, submit, allResults }: { anchor: RefObject<HTMLButtonElement | null>; voiceOnOpen: boolean; query: string; change: (s: string) => void; movies: Movie[]; busy: boolean; phase: SearchPhase; error: string; close: () => void; choose: (m: Movie) => void; submit: (e: FormEvent) => void; allResults: (format: Format) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const dismiss = useDialogDismiss(dialog, close, 0)
  const [selected, setSelected] = useState(0)
  const [format, setFormat] = useState<Format>('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const searching = Boolean(query.trim())
  const voice = useVoiceSearch(getLanguage() === 'en' ? 'en-US' : 'ru-RU', value => {
    change(value)
    setFilterOpen(false)
    input.current?.focus()
  })
  const voiceActive = voice.status === 'preparing' || voice.status === 'listening'
  const voiceMessage = {
    idle: '',
    preparing: t('Готовим голосовой ввод…'),
    listening: t('Слушаю…'),
    unavailable: t('Голосовой ввод недоступен. В Windows можно нажать Win + H.'),
    empty: t('Не удалось расслышать. Попробуйте ещё раз.'),
  }[voice.status]
  const expanded = searching || movies.length > 0
  useEffect(() => { if (voiceOnOpen) void voice.toggle() }, [voiceOnOpen, voice.toggle])
  const rows = movies.filter(m => !searching || format === 'all' || m.type === (format === 'films' ? 'film' : 'series')).slice(0, 8)
  const direct = /^https?:|^[1-9]\d{0,11}$/.test(query.trim()) && !isExternalTitleQuery(query)
  const active = Math.min(selected, Math.max(0, rows.length - 1))

  useEffect(() => { const node = dialog.current; node?.showModal(); input.current?.focus(); return () => node?.close() }, [])
  useEffect(() => setSelected(0), [query, format])
  useLayoutEffect(() => { const scroller = panel.current?.querySelector('.docs-search-scroll'); if (scroller) scroller.scrollTop = 0 }, [query, format])
  useLayoutEffect(() => {
    const node = dialog.current
    const trigger = anchor.current
    if (!node || !trigger) return
    const align = () => {
      const rect = trigger.getBoundingClientRect()
      node.toggleAttribute('data-anchored', rect.width >= 160)
      node.style.setProperty('--search-x', String(rect.x + rect.width / 2) + 'px')
      node.style.setProperty('--search-y', String(rect.y) + 'px')
      node.style.setProperty('--search-width', String(rect.width) + 'px')
    }
    const observer = new ResizeObserver(align)
    observer.observe(trigger)
    window.addEventListener('resize', align)
    align()
    return () => { observer.disconnect(); window.removeEventListener('resize', align) }
  }, [anchor])
  // Keep the input anchored while the surface grows downward, including late results.
  useLayoutEffect(() => {
    const node = content.current
    if (!node) return
    const measure = () => { if (panel.current) panel.current.style.height = `${node.offsetHeight}px` }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!filterOpen) return
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus()
    const outside = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node) && !filterButton.current?.contains(e.target as Node)) setFilterOpen(false) }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [filterOpen])
  const closeFilter = () => { setFilterOpen(false); filterButton.current?.focus() }
  const selectRow = (index: number) => {
    setSelected(index)
    dialog.current?.querySelector<HTMLElement>(`#suggestion-${rows[index]?.id}`)?.scrollIntoView({ block: 'nearest' })
  }

  return <dialog ref={dialog} className="docs-search" aria-label={t("Поиск фильмов и сериалов")} onCancel={e => { e.preventDefault(); if (filterOpen) closeFilter(); else dismiss() }} onClick={e => {
    if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss() }
  }}>
    <div ref={panel} className="docs-search-panel" data-expanded={expanded}>
      <div className="docs-search-scroll">
        <div ref={content} className="docs-search-content">
          <form className="docs-search-field" onSubmit={e => { e.preventDefault(); if (!expanded) return; if (rows[active] && !direct) choose(rows[active]); else if (direct) submit(e); else allResults(format) }}>
            <button type="submit" className="docs-search-submit" aria-label={t("Поиск")} disabled={!expanded}><Search size={18} aria-hidden="true"/></button>
            <input ref={input} value={query} maxLength={500} onChange={e => { change(e.target.value); setFilterOpen(false) }} role="combobox" aria-label={t("Поиск фильмов")} aria-expanded={expanded && rows.length > 0} aria-controls="search-suggestions" aria-autocomplete="list" aria-activedescendant={expanded && rows[active] ? `suggestion-${rows[active].id}` : undefined} placeholder={t("Название, сюжет, актёр, ссылка или ID")} autoComplete="off" spellCheck={false} onKeyDown={e => {
              if (e.nativeEvent.isComposing) return
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) { e.preventDefault(); selectRow((active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length) }
            }}/>
            {query && <button type="button" className="docs-search-clear" aria-label={t("Очистить поиск")} onClick={() => { change(''); setFilterOpen(false); input.current?.focus() }}><X size={16}/></button>}
          </form>
          {voiceMessage && <p className="docs-search-message docs-search-voice-status" role="status">{voiceMessage}</p>}
          {expanded && <div className="docs-search-body">
            {!searching ? <h2 className="quick-access-label">{t("Быстрый доступ")}</h2> : <div className="docs-search-tools">
              <button ref={filterButton} type="button" aria-label={t("Формат поиска")} aria-haspopup="menu" aria-expanded={filterOpen} aria-controls={filterOpen ? 'search-format-menu' : undefined} className="docs-search-chip" onClick={() => setFilterOpen(v => !v)} onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setFilterOpen(true) } }}>{format==='series'?<Tv size={15}/>:<Film size={15}/>}<span key={format}>{t(formats.find(f => f.value === format)?.label ?? '')}</span><ChevronDown size={12}/></button>
              {busy && <SearchProgress phase={phase} />}
            </div>}
            {searching && error && <p role="alert" className="docs-search-message">{error}</p>}
            <div id="search-suggestions" role="listbox" aria-label={t("Результаты поиска")} aria-busy={searching && busy}>
              {rows.map((m, i) => <button type="button" id={`suggestion-${m.id}`} role="option" aria-selected={i === active} className="docs-search-result" key={m.id} onPointerMove={() => { if (i !== active) setSelected(i) }} onClick={() => choose(m)}>
                <span className="search-result-art"><MoviePoster movie={m} decorative/></span>
                <span className="docs-search-result-text">
                  <strong>{m.title}</strong>
                  <small>{(!searching && resumeCaption(m)) || [m.type === 'series' ? t("Сериал") : t("Фильм"), m.year, m.original !== m.title && m.original].filter(Boolean).join(' · ')}</small>
                  {!searching && <ResumeLine movie={m}/>}
                </span>
                <ArrowRight size={16}/>
              </button>)}
            </div>
            {!busy && !rows.length && !error && <p className="docs-search-message" role="status">{direct ? t("Нажмите Enter, чтобы открыть ссылку или ID.") : query.trim().length < 2 ? t("Введите хотя бы две буквы, ID или ссылку на фильм.") : t("Ничего не найдено по запросу «{0}».", query.trim())}</p>}
            {!busy && !rows.length && !direct && query.trim().length >= 2 && !isExternalTitleQuery(query) && <button className="docs-search-all" type="button" onClick={() => {
              const url = new URL('https://www.google.com/search')
              url.searchParams.set('q', `${query.trim()} ${t('фильм или сериал')}`)
              void window.kadr?.navigate('external-url', url.href)
            }}>{t('Искать в Google')}<ExternalLink size={15}/></button>}
            {searching && <button className="docs-search-all" type="button" onClick={() => { if (direct) input.current?.form?.requestSubmit(); else allResults(format) }}>{direct ? t("Открыть ссылку или ID") : t("Все результаты")}<ArrowRight size={15}/></button>}
          </div>}
        </div>
      </div>
    </div>
    <button className="docs-search-voice" type="button" aria-label={t("Голосовой поиск")} aria-pressed={voiceActive} onClick={() => { input.current?.focus(); void voice.toggle() }}><Mic size={18} aria-hidden="true"/></button>
    {filterOpen && <div ref={menu} id="search-format-menu" className="docs-search-menu" role="menu" aria-label={t("Формат поиска")} onKeyDown={e => {
      const buttons = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]') || [])]
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFilter() }
      if (e.key === 'Tab') setFilterOpen(false)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus() }
      if (e.key === 'Home') { e.preventDefault(); buttons[0]?.focus() }
      if (e.key === 'End') { e.preventDefault(); buttons.at(-1)?.focus() }
    }}>{formats.map(f => <button type="button" role="menuitemradio" aria-checked={format === f.value} key={f.value} onClick={() => { setFormat(f.value); setFilterOpen(false); input.current?.focus() }}>{f.value === 'series' ? <Tv size={16}/> : <Film size={16}/>}<span>{t(f.label)}</span>{format === f.value && <Check size={15}/>}</button>)}</div>}
  </dialog>
}
