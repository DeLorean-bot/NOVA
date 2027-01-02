import { SearchHint, MoodCaption, MoodShortcuts, SearchHelp } from './SearchHelp'
import { SegmentedControl } from 'glisse'
import { remainingCaption, resumeCaption, ResumeLine } from './ResumeShelf'
import { getLanguage, t } from './i18n'
import { Mic, Square, Star } from 'lucide-react'
import { useVoiceSearch } from './useVoiceSearch'
import { useDialogDismiss } from './useDialogDismiss'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react'
import { ArrowRight, Search, X } from './icons'
import type { Movie, SearchPhase } from './types'
import { MoviePoster } from './MoviePoster'
import { isExternalTitleQuery } from './search'
import { SearchProgress } from './SearchProgress'

type Format = 'all' | 'films' | 'series'
const formats: { value: Format; label: string }[] = [{ value: 'all', label: 'Всё' }, { value: 'films', label: 'Фильмы' }, { value: 'series', label: 'Сериалы' }]

export function SearchDialog({ history, anchor, voiceOnOpen, query, change, movies, busy, phase, error, close, choose, submit, allResults }: { history: Movie[]; anchor: RefObject<HTMLButtonElement | null>; voiceOnOpen: boolean; query: string; change: (s: string) => void; movies: Movie[]; busy: boolean; phase: SearchPhase; error: string; close: () => void; choose: (m: Movie) => void; submit: (e: FormEvent) => void; allResults: (format: Format) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const dismiss = useDialogDismiss(dialog, close, 0)
  const [selected, setSelected] = useState(0)
  const [format, setFormat] = useState<Format>('all')
  const watched = useMemo(() => new Map(history.map(movie => [movie.id, movie])), [history])
  const searching = Boolean(query.trim())
  const voice = useVoiceSearch(getLanguage() === 'en' ? 'en-US' : 'ru-RU', value => {
    change(value)
    input.current?.focus()
  })
  const voiceActive = voice.status === 'preparing' || voice.status === 'listening' || voice.status === 'processing'
  const voiceMessage = {
    idle: '',
    downloadFailed: getLanguage() === 'en' ? 'Voice model unavailable. Check your connection and try again.' : 'Не удалось загрузить модель речи. Проверьте подключение и повторите попытку.',
    preparing: voice.download === null ? t('Готовим голосовой ввод…') :
      (getLanguage() === 'en' ? 'Downloading English speech model · ' : 'Загружаем русскую модель речи · ') + voice.download + '%',
    listening: t('Слушаю…'),
    processing: t('Распознаём речь…'),
    denied: t('Разрешите доступ к микрофону в настройках конфиденциальности Windows.'),
    missing: t('Микрофон не найден или занят. Проверьте устройство ввода.'),
    failed: t('Не удалось запустить голосовой поиск. Повторите попытку.'),
    empty: t('Не удалось расслышать. Попробуйте ещё раз.'),
  }[voice.status]
  const expanded = searching || movies.length > 0
  useEffect(() => { if (voiceOnOpen) void voice.toggle() }, [voiceOnOpen, voice.toggle])
  const [shown,setShown] = useState(20)
  const matches = movies.filter(m => !searching || format === 'all' || m.type === (format === 'films' ? 'film' : 'series'))
  const rows = matches.slice(0,shown)
  const direct = /^https?:|^[1-9]\d{0,11}$/.test(query.trim()) && !isExternalTitleQuery(query)
  const filteredOut = searching && !direct && !rows.length && movies.length > 0 && format !== 'all'
  const resetFormat = () => { setFormat('all'); input.current?.focus() }
  const replaceQuery = (text: string) => { voice.cancel(); change(text); input.current?.focus() }
  const active = Math.min(selected, Math.max(0, rows.length - 1))

  useEffect(() => { const node = dialog.current; node?.showModal(); input.current?.focus(); return () => node?.close() }, [])
  useLayoutEffect(() => {setSelected(0);setShown(20)}, [query, format])
  useLayoutEffect(() => { const scroller = dialog.current?.querySelector('#search-suggestions'); if (scroller) scroller.scrollTop = 0 }, [query, format])
  useLayoutEffect(() => {
    const node = dialog.current
    const trigger = anchor.current
    if (!node || !trigger) return
    const align = () => {
      const rect = trigger.getBoundingClientRect()
      node.style.setProperty('--field-width', rect.width>=240 ? rect.width+'px':'100%')
      node.style.setProperty('--search-x', String(rect.width >= 160 ? rect.x + rect.width / 2 : window.innerWidth / 2) + 'px')
      node.style.setProperty('--search-y', String(rect.y) + 'px')
    }
    const observer = new ResizeObserver(align)
    observer.observe(trigger)
    window.addEventListener('resize', align)
    align()
    return () => { observer.disconnect(); window.removeEventListener('resize', align) }
  }, [anchor])
  const exit = () => { voice.cancel(); dismiss() }
  const selectRow = (index: number) => {
    if(index>=shown)setShown(index+20)
    setSelected(index)
    requestAnimationFrame(()=>dialog.current?.querySelector<HTMLElement>('#suggestion-'+matches[index]?.id)?.scrollIntoView({block:'nearest'}))

  }

  return <dialog ref={dialog} className="docs-search" aria-label={t("Поиск фильмов и сериалов")} onCancel={e => { e.preventDefault(); exit() }} onClick={e => {
    if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) exit() }
  }}>
    <div className="docs-search-panel">
      <form className="docs-search-field" onSubmit={e => { e.preventDefault(); if (voiceActive || !expanded) return; if (rows[active] && !direct) choose(rows[active]); else if (direct) submit(e); else if (filteredOut) resetFormat(); else if (query.trim().length >= 2) allResults(format) }}>
        <button type="submit" className="docs-search-submit" aria-label={t("Поиск")} disabled={!expanded || voiceActive}><Search size={18} aria-hidden="true"/></button>
        <span className="hint-field"><input ref={input} value={query} maxLength={500} onChange={e => { voice.cancel(); change(e.target.value) }} role="combobox" aria-label={t("Поиск фильмов")} aria-expanded={expanded && rows.length > 0} aria-controls="search-suggestions" aria-autocomplete="list" aria-activedescendant={expanded && rows[active] ? `suggestion-${rows[active].id}` : undefined}  title={t("Название, сцена, персонаж, год, ссылка или ID")} autoComplete="off" spellCheck={false} onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) { e.preventDefault(); selectRow((active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length) }
        }}/>{!query && !voiceActive && <SearchHint english={getLanguage()==='en'}/>}</span>
        {query && <button type="button" className="docs-search-clear" aria-label={t("Очистить поиск")} onClick={() => { voice.cancel(); change(''); input.current?.focus() }}>{t("Очистить")}</button>}
        <button type="button" className="docs-search-voice" aria-pressed={voiceActive} aria-label={t(voiceActive ? "Отменить голосовой поиск" : "Голосовой поиск")} onClick={() => { input.current?.focus(); void voice.toggle() }}>
          {voiceActive ? <Square size={13} fill="currentColor"/> : <Mic size={18}/>}
        </button>
        <button type="button" className="docs-search-close" aria-label={t("Закрыть поиск")} onClick={exit}><X size={18}/></button>
      </form>
      {voiceMessage && <p className="docs-search-message docs-search-voice-status" role="status">{voiceMessage}</p>}
      {!expanded && !voiceMessage && <div className="docs-search-body"><SearchHelp english={getLanguage() === 'en'} query="" replace={replaceQuery}/></div>}
      {expanded && <div className="docs-search-body">
        {!searching && <MoodShortcuts english={getLanguage()==='en'} replace={replaceQuery}/>}
        {!searching ? <h2 className="quick-access-label">{t("Быстрый доступ")}</h2> : <div className="docs-search-tools">
          <SegmentedControl className="nova-search-formats" aria-label={t("Формат поиска")}
            items={formats.map(f => ({value:f.value,label:t(f.label)}))} value={format}
            onValueChange={next => { setFormat(next as Format); input.current?.focus() }}/>
          {busy && <SearchProgress phase={phase} />}
        </div>}
        {searching && <MoodCaption english={getLanguage()==='en'} query={query}/>}
        {searching && error && <p role="alert" className="docs-search-message">{error}</p>}
        <div id="search-suggestions" onScroll={e=>{
          const list=e.currentTarget
          if(shown<matches.length && list.scrollHeight-list.scrollTop-list.clientHeight<240)setShown(n=>n+20)
        }} role="listbox" aria-label={t("Результаты поиска")} aria-busy={searching && busy}>
          {rows.map((m, i) => {
            const progress = watched.get(m.id) ?? m
            const status = progress.completed ? (getLanguage() === "en" ? "Watched" : "Просмотрено") : resumeCaption(progress)
            return <button type="button" id={`suggestion-${m.id}`} role="option" aria-selected={i === active} className="docs-search-result" key={m.id} onPointerMove={() => { if (i !== active) setSelected(i) }} onClick={() => choose(m)}>
            <span className="search-result-art"><MoviePoster movie={m} decorative/></span>
            <span className="docs-search-result-text">
              <strong>{m.title}</strong>
              <small>{m.episodeMatch || (!searching && status) || [m.type === 'series' ? t("Сериал") : t("Фильм"), m.year, searching && status, m.original !== m.title && m.original].filter(Boolean).join(' · ')}</small>
              <ResumeLine movie={progress}/>
            </span>
            {!searching && remainingCaption(m) ? <span className="search-time">{remainingCaption(m)}</span> :
              !!m.rating && <span className="search-score"><Star size={13}/>{m.rating.toFixed(1)}</span>}
            <ArrowRight size={16}/>
          </button>})}
        </div>
        {!busy && !rows.length && !error && (direct || query.trim().length < 2
          ? <p className="docs-search-message" role="status">{direct ? t("Нажмите Enter, чтобы открыть ссылку или ID.") : t("Введите хотя бы две буквы, ID или ссылку на фильм.")}</p>
          : <SearchHelp english={getLanguage() === 'en'} query={query} replace={replaceQuery} showAll={filteredOut ? resetFormat : undefined}/>)}
        {searching && (direct || rows.length > 0 || !!error) && <button className="docs-search-all" type="button" onClick={() => { if (direct) input.current?.form?.requestSubmit(); else allResults(format) }}>{direct ? t("Открыть ссылку или ID") : t("Все результаты")}<ArrowRight size={15}/></button>}
      </div>}
    </div>
  </dialog>
}
