import { similarPicks, likedSource } from './similar'
import { SimilarShelf } from './SimilarShelf'
import { moodCandidates, moodIntent, viewerSearch } from './mood'
import { useAssociations } from './useAssociations'
import { useRatingProfile } from './useRatingProfile'
import { FilmMenu, showFilmMenu } from './FilmMenu'
import { RateLater, seasonVotes } from './TitleRating'
import { useRecommendationFeedback, RecommendationFeedback, type FeedbackControls } from './RecommendationFeedback'
import { Button as GlassButton } from 'glisse'
import { usePosterRange } from './usePosterRange'
import { CardFacts, useGenreIcons } from './GenreDisplay'
import { Presence, byTrend, communityPicks, useLive } from './LiveCommunity'
import { Audience, goal } from './Audience'
import { AmbientArtwork } from './AmbientArtwork'
import { appendCatalogPage, refreshCatalogHead } from './appendCatalogPage'
import { HomeGenres, HomeLibrary, ALL_GENRES } from './HomeBrowse'
import { WatchPlan } from './WatchPlan'
import { finishAt } from './plan'
import { ResumeShelf } from './ResumeShelf'
import { quickAccess } from './quickAccess'
import { useViewingHistory, ViewingHistory } from './ViewingHistory'
import { ChevronLeft, ChevronRight as NextSlide, Copy, Minus, Menu, Square } from 'lucide-react'
import { genreLabel, getLanguage, setLanguage, t, useLanguage, type LanguageMode } from './i18n'
import { MoviePoster } from './MoviePoster'
import { excludesCountry, matchesRegions } from './catalog-regions'
import { CountryFilter } from './CountryFilter'
import { PosterHover } from './PosterHover'
import { lazy, Suspense, startTransition, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type CSSProperties } from 'react'
import { Bell, ArrowDown, ArrowLeft, ArrowRight, Bookmark, Collection, Check, ChevronRight, Clapperboard, Clock3, ExternalLink, Film, Globe2, House, Info, Maximize2, Play, Plus, RotateCw, Search, Settings2, Settings, Tv, X, CalendarDays } from './icons'
import type { AppState, CommunityRating, Movie, RemoteTab, SearchPhase } from './types'
import { useCatalogNavigation, type Section } from './useCatalogNavigation'
import { AppNavigation, CatalogLayoutToggle, SectionNavigation, PremiereNavigation, FormatTabs, PageFrame, type CatalogLayout } from './AppNavigation'
import { visitPanel, type PanelPage, type NavigationGroup } from './navigation-model'
import { useInputModality } from './useInputModality'
import { useConnectionRetry } from './useConnectionRetry'
import { useCommunity } from './useCommunity'
import type { CatalogPosition } from './CatalogScene'
import { useAppearance } from './useAppearance'
import { version } from '../package.json'
import { Select } from './Select'
import {LibraryRail,FindInLibrary,RecentList} from './LibraryView'
import { getContent, isExternalTitleQuery, searchMovies, catalogQuery } from './search'
import { recommendations } from './recommendations'
import { useRecommendations } from './useRecommendations'
import { allowedSuggestion, EMPTY_TASTE } from './taste'
import { SupportDialog } from './SupportDialog'
import { SearchDialog } from './SearchDialog'
import { SearchProgress } from './SearchProgress'
import { UpcomingPage } from './UpcomingPage'
import { RecommendationShelf, RatingsPrompt } from './RecommendationShelf'
import { WatchFinale } from './WatchFinale'
import { FeedbackToast } from './FeedbackToast'
import { PlayerMenu } from './PlayerMenu'
import { WatchExtras } from './WatchExtras'
import './playback.css'
import { Lists, Suggestion, dockPlayer } from './LibraryTools'
const SettingsDialog = lazy(() => import('./SettingsDialog'))
const TasteDialog = lazy(() => import('./TasteDialog'))
import MovieDetails, { PlaybackInfo } from './MovieDetails'
import ProfilePage from './ProfilePage'
import CatalogScene from './CatalogScene'

const EMPTY: AppState = { profile: {name: 'Моя NOVA', avatar: ''}, favorites: [], history: [], releases: [], sites: [], tabs: [], active: null, source: 'https://brogiro.top', theme: window.kadr?.initialTheme || 'light', motion: window.kadr?.initialMotion !== false, glassBackground: window.kadr?.initialGlassBackground !== false, taste:EMPTY_TASTE, scores:{}, sidebarCollapsed: Boolean(window.kadr?.initialSidebarCollapsed), immersive: false, fullscreen: false }
const api = window.kadr
async function lookupAssociation(id:number) {
  return (await api?.search(String(id),1))?.movies.find(movie=>movie.id===id)
}
const INITIAL_APPEARANCE = { theme: EMPTY.theme, motion: EMPTY.motion, glassBackground: EMPTY.glassBackground }
const names: Record<Section, string> = { home: 'Обзор', search: 'Поиск', trending: 'В тренде', new: 'Новинки', films: 'Фильмы', series: 'Сериалы', favorites: 'Моя коллекция', history: 'Недавнее', releases: 'Скоро выйдет' }
type BrowseState = { movies: Movie[]; nextPage: number | null; loading: boolean; error: string }
type FeedType = 'films' | 'series'
type BrowseOptions = NonNullable<Parameters<NonNullable<typeof api>['browse']>[2]>
const catalogYear = new Date().getFullYear()
const releaseYears = Array.from({ length: catalogYear - 1888 + 1 }, (_, i) => String(catalogYear - i))
const browseKey = (type: FeedType, options: BrowseOptions) => `browse:${type}:${options.minYear ?? 'all'}:${options.order ?? 'date'}`
const BROWSE_EMPTY: BrowseState = { movies: [], nextPage: 1, loading: false, error: '' }

function manualMovie(id: number, type: 'film' | 'series' = 'film', title = t("Кинопоиск · {0}", id)): Movie {
  return { id, type, title, original: '', year: null, poster: '', cover: '', rating: null, age: '', genres: [], description: '' }
}
export default function App() {
  useInputModality()
  const uiLanguage = useLanguage()
  const [snapshot, setState] = useState(EMPTY)
  const [navStyle,setNavStyle] = useState<'text'|'icons'|'both'>(() => {
    const saved = localStorage.getItem('nova.nav-style')
    return saved === 'icons' || saved === 'both' ? saved : 'text'
  })
  const [captionCollapsed, setCaptionCollapsed] = useState(false)
  const [profileReady, setProfileReady] = useState(!api)
  const startupDone = true
  const [languageMode, setLanguageMode] = useState<LanguageMode>(api?.initialLanguageMode ?? getLanguage())
  const [update, setUpdate] = useState<import('./types').UpdateStatus>({ phase: 'idle' })
  const [dismissedUpdate, setDismissedUpdate] = useState('')
  const [updateFocus, setUpdateFocus] = useState(0)
  const [communityFocus, setCommunityFocus] = useState(0)
  const { section, group, startSearch, navigate: setSection, navigateGroup, back, forward, query, filter, genre, sort, year, regions, resetFilters, setFilter, setGenre, setSort, setYear, setRegions } = useCatalogNavigation()
  const [excludedCountries, setExcludedCountries] = useState<string[]>([])
  const [catalogLayout, setCatalogLayout] = useState<CatalogLayout>(() => localStorage.getItem('nova.catalog-layout') === 'list' ? 'list' : 'grid')
  const catalogPositions = useRef(new Map<string, CatalogPosition>())
  const [navigationInstant, setNavigationInstant] = useState(false)
  const [forYou, setForYou] = useState(true)
  const catalogViewKey = JSON.stringify([section, section === 'home' && forYou, query, filter, genre, sort, year, [...regions].sort(), [...excludedCountries].sort(), group !== 'home' && catalogLayout])
  const [movies, setMovies] = useState<Record<'films' | 'series', Movie[]>>({ films: [], series: [] })
  const [browse, setBrowse] = useState<Record<string, BrowseState>>({})
  const [pages, setPages] = useState({ films: 0, series: 0 })
  const [more, setMore] = useState({ films: true, series: true })
  const [loading, setLoading] = useState({ films: false, series: false })
  const [errors, setErrors] = useState({ films: '', series: '' })
  const [suggesting,setSuggesting]=useState(false)
  const [selectedList,setSelectedList]=useState('')
  const [supportOpen, setSupportOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [voiceOnOpen, setVoiceOnOpen] = useState(false)
  useEffect(()=>{ if(!searchOpen)return; const id='search-overlay';window.dispatchEvent(new CustomEvent('kadr:select-open',{detail:{id,open:true,nativeSafe:false}}));return()=>{window.dispatchEvent(new CustomEvent('kadr:select-open',{detail:{id,open:false}}))} },[searchOpen])
  const [searchDraft, setSearchDraft] = useState('')
  const activeQuery = searchOpen ? searchDraft : query
  const associations = useAssociations(moodIntent(activeQuery) ? '' : activeQuery,lookupAssociation,snapshot.history,snapshot.scores)
  const queryRef = useRef(query); queryRef.current = query
  const [heroIndex, setHeroIndex] = useState(() => Math.floor(Math.random() * 8))
  const [heroPaused, setHeroPaused] = useState(false)
  const [badCovers, setBadCovers] = useState<Set<number>>(new Set())
  const [panelHistory, setPanelHistory] = useState<PanelPage[]>([])
  const [companion, setCompanion] = useState<{ movie: Movie; episodeEnded: boolean; finished: boolean; season?:number; final?:boolean; detected?:boolean } | null>(null)
  const panel = panelHistory.at(-1)
  const profileOpen = panel === 'profile', settingsOpen = panel === 'settings', tasteOpen = panel === 'taste'
  const openPanel = (next: PanelPage) => { setDetail(null); setCompanion(null); setPanelHistory(old => visitPanel(old, next)) }
  const backPanel = () => setPanelHistory(old => old.slice(0, -1))
  const [libraryTerm,setLibraryTerm]=useState('')
  const [planTab,setPlanTab]=useState<''|'time'|'calendar'>('')
  const [releaseTab, setReleaseTab] = useState<'calendar' | 'following'>('calendar')
  const [detail, setDetail] = useState<Movie | null>(null)
  const [notification, setNotification] = useState<{ id: number; message?: string; feedback?: import('./types').FeedbackNotice; action?: { label: string; run: () => Promise<void> } } | null>(null)
  const nextNotification = useRef(0)
  const [selectOpen, setSelectOpen] = useState(false)
  const [unsafeMenu, setUnsafeMenu] = useState(false)
  const [miniRating,setMiniRating]=useState(true)
  const [remoteStill, setRemoteStill] = useState<string | null>(null)
  const launching = useRef(false)
  const [pendingMovie, setWatching] = useState<Movie | null>(null)
  const watching = pendingMovie?.id ?? null
  const searchAnchor = useRef<HTMLButtonElement>(null)
  const searchCache = useRef(new Map<string, { query: string; movies: Movie[]; nextPage: number | null }>())
  const searchInFlight = useRef(0)
  const failedSearchPage = useRef(1)
  const [indexing, setIndexing] = useState(false)
  const [searchPhase, setSearchPhase] = useState<SearchPhase>('catalog')
  const [indexError, setIndexError] = useState('')
  const [remoteResults, setRemoteResults] = useState<{ query: string; movies: Movie[]; nextPage: number | null }>({ query: '', movies: [], nextPage: null })
  const searchRevision = useRef(0)
  const remoteSlot = useRef<HTMLDivElement>(null)
  const busy = useRef(new Set<string>())



  const notify = useCallback((message: string, action?: { label: string; run: () => Promise<void> }) => {
    setNotification({ id: ++nextNotification.current, message, action })
  }, [])
  const openUpdates = useCallback(() => {
    setSearchOpen(false)
    setDetail(null)
    setCompanion(null)
    setPanelHistory(previous => visitPanel(previous, 'settings'))
    setCommunityFocus(0)
    setUpdateFocus(previous => previous + 1)
  }, [])
  const openCommunity = useCallback(async () => {
    setSearchOpen(false)
    setDetail(null)
    setCompanion(null)
    setUpdateFocus(0)
    setPanelHistory(previous => visitPanel(previous, 'settings'))
    setCommunityFocus(previous => previous + 1)
  }, [])
  const { appearance, toggleTheme, changeToggle } = useAppearance(INITIAL_APPEARANCE, notify)
  const state = useMemo(() => ({ ...snapshot, ...appearance }), [snapshot, appearance])
  const changeLanguage = async (next: LanguageMode) => {
    if (languageMode === next || !api) return
    try { setLanguage(await api.language(next)); setLanguageMode(next) }
    catch { notify(t('Не удалось сохранить язык')) }
  }
  const perform = useCallback(async (action: () => Promise<unknown>) => {
    try { await action() } catch (e) { notify((e as Error).message) }
  }, [notify])

  const loadPage = useCallback(async (type: 'films' | 'series', page: number) => {
    if (!api || busy.current.has(type)) return
    busy.current.add(type); setLoading(p => ({ ...p, [type]: true })); setErrors(p => ({ ...p, [type]: '' }))
    try {
      const result = await api.catalog(type, page)
      setMovies(p => ({ ...p, [type]: appendCatalogPage(p[type], result.movies) }))
      setPages(p => ({ ...p, [type]: page })); setMore(p => ({ ...p, [type]: result.hasMore }))
    } catch (e) { setErrors(p => ({ ...p, [type]: (e as Error).message })) }
    finally { busy.current.delete(type); setLoading(p => ({ ...p, [type]: false })) }
  }, [])

  const loadBrowse = useCallback(async (type: FeedType, page: number, options: BrowseOptions) => {
    const key = browseKey(type, options)
    if (!api || busy.current.has(key)) return
    busy.current.add(key)
    setBrowse(previous => ({ ...previous, [key]: { ...(previous[key] ?? BROWSE_EMPTY), loading: true, error: '' } }))
    try {
      const result = await api.browse(type, page, options)
      startTransition(() => {
        setBrowse(p => ({ ...p, [key]: { movies: appendCatalogPage(p[key]?.movies ?? [], result.movies), nextPage: result.nextPage, loading: false, error: '' } }))
      })
    } catch (e) { setBrowse(p => ({ ...p, [key]: { ...p[key], loading: false, error: (e as Error).message } })) }
    finally { busy.current.delete(key) }
  }, [])

  useEffect(() => {
    if (!api) { notify(t("Для работы с каталогом откройте приложение NOVA для Windows.")); return }
    let active = true, receivedUpdate = false
    const stop = api.onState(next => { receivedUpdate = true; setState(next); setProfileReady(true) })
    const stopTab = api.onTab?.(tab => setState(prev => {
      const index = prev.tabs.findIndex(item => item.id === tab.id)
      if (index < 0) return prev
      const tabs = prev.tabs.slice()
      tabs[index] = tab
      return {...prev, tabs}
    }))
    let receivedStatus = false
    const acceptUpdate = setUpdate
    const stopUpdate = api.onUpdateStatus(status => { receivedStatus = true; acceptUpdate(status) })
    const stopShowUpdates = api.onShowUpdates(openUpdates)
    const stopSharingNotice = api.onCommunitySharingEnabled(() => {
      notify(t('Обмен оценками включён. Его можно отключить в настройках.'), { label: t('Настройки'), run: openCommunity })
    })
    const reconnect = () => { void api.checkUpdate(true).catch(() => {}); void api.reconnectCommunity().catch(() => {}) }
    window.addEventListener('online', reconnect)
    const stopSearchPhase = api.onSearchPhase((id, phase, partial) => {
      if (id !== searchRevision.current || id !== searchInFlight.current) return
      setSearchPhase(phase)
      if (partial) setRemoteResults({...partial,nextPage:null})
    })
    void api.updateStatus().then(status => { if (active && !receivedStatus) acceptUpdate(status) }).catch(() => {})
    api.state().then(initial => { if (active && !receivedUpdate) setState(initial) })
      .catch(error => { if (active) notify(error.message) }).finally(() => { if (active) setProfileReady(true) })
    void loadPage('films', 1)
    void loadPage('series', 1)
    const stopFeedback=api.onFeedback(feedback => setNotification({ id: ++nextNotification.current, feedback }))
    const stopFocus = api.onFocusSearch(() => {
      if (document.querySelector('dialog.support-dialog[open]')) return
      const address = document.querySelector<HTMLInputElement>('.browser-address')
      if (address) { address.focus(); address.select() }
      else { setVoiceOnOpen(false); setSearchDraft(queryRef.current); setSearchOpen(true) }
    })
    const stopReleases = api.onShowReleases(() => { api.home(); setPanelHistory([]); setDetail(null); setCompanion(null); setSection('releases') })
    const stopNotice = api.onShowNotice?.(movie=>{ void api.home(); void api.readReleases(movie.id); setPanelHistory([]);setCompanion(null);setSearchOpen(false);setDetail(movie) })
    const stopFinished = api.onWatchFinished((movie,season,final,rated,detected) => {
      if(season && seasonVotes(movie.id)[season] && (!final || rated)) return
      goal('watch_complete')
      setSearchOpen(false); setDetail(null); setPanelHistory([]); setCompanion({ movie, season, final, detected, episodeEnded: false, finished: true })
    })
    return () => { active = false; window.removeEventListener('online', reconnect); stop(); stopTab?.(); stopUpdate(); stopShowUpdates(); stopSharingNotice(); stopSearchPhase(); stopFeedback(); stopFocus(); stopReleases(); stopNotice?.(); stopFinished() }
  }, [notify, openUpdates, openCommunity, loadPage])

  const buildSearchIndex = useCallback(async (page = 1) => {
    if (!api || searchInFlight.current === searchRevision.current) return
    const text = activeQuery.trim()
    const revision = ++searchRevision.current
    searchInFlight.current = revision
    setIndexing(true); setIndexError(''); setSearchPhase('catalog')
    try {
      const mood = moodIntent(text)
      const result = mood
        ? await moodCandidates(mood, title=>api.search(title,1), type=>api.catalog(type,2))
        : await api.search(catalogQuery(text), page, revision)
      if (revision !== searchRevision.current) return
      const previous = searchCache.current.get(text)
      const movies = appendCatalogPage(page > 1 ? previous?.movies ?? [] : [], result.movies)
      const entry = { query: text, movies, nextPage: result.nextPage }
      searchCache.current.delete(text)
      searchCache.current.set(text, entry)
      if (searchCache.current.size > 12) {
        const oldest = searchCache.current.keys().next().value
        if (oldest !== undefined) searchCache.current.delete(oldest)
      }
      setRemoteResults(entry)
    } catch (error) {
      if (revision !== searchRevision.current) return
      failedSearchPage.current = page
      setIndexError((error as Error).message)
    } finally {
      if (revision === searchRevision.current) {
        searchInFlight.current = 0
        setIndexing(false)
      }
    }
  }, [activeQuery])
  useEffect(() => {
    ++searchRevision.current
    setIndexError('')
    setSearchPhase('catalog')
    const text = activeQuery.trim()
    const cached = searchCache.current.get(text)
    if (cached) { setRemoteResults(cached); setIndexing(false); return }
    if (text.length < 2 || (/^https?:\/\//i.test(text) && !getContent(text) && !isExternalTitleQuery(text))) { setIndexing(false); return }
    setIndexing(true)
    const timer = setTimeout(() => buildSearchIndex(), 350)
    return () => { clearTimeout(timer); ++searchRevision.current }
  }, [activeQuery, buildSearchIndex])

  useLayoutEffect(() => { document.documentElement.dataset.theme = state.theme }, [state.theme])
  useLayoutEffect(() => { document.documentElement.dataset.motion = state.motion ? 'on' : 'off'; window.dispatchEvent(new Event('kadr:motion-change')) }, [state.motion])
  const remote = state.tabs.find(t => t.id === state.active)
  const community = useCommunity(Boolean(startupDone && state.community?.configured && section === 'home' && !remote && !panel && !detail), Boolean(state.community?.pending))
  const parkedPlayer = state.active === null ? state.tabs.find(tab => tab.kind === 'player') : undefined
  const savedPlayer = !state.active && !parkedPlayer && state.history.find(m=>m.id===state.lastPlayer && !m.completed)
  const preview = parkedPlayer || (savedPlayer ? {movie:savedPlayer,title:savedPlayer.title,id:''} : undefined)
  const picks = useRecommendations(state.history, state.favorites, profileReady && (Boolean(companion) || (!remote && section === 'home' && !query.trim())),state.taste, state.scores)
  const pageActive = Boolean(detail || companion || settingsOpen || tasteOpen || profileOpen)
  const [infoTab,setInfoTab] = useState<string|null>(null)
  const infoMovie = infoTab===remote?.id && !pageActive && !searchOpen && !supportOpen && !suggesting ? remote.movie : null
  useEffect(()=>{ if(!infoMovie && infoTab) setInfoTab(null) },[infoMovie,infoTab])
  const overlay = pageActive || searchOpen || supportOpen || suggesting || !!infoMovie
  const miniVisible=companion?.finished && miniRating && remote?.kind==='player' && remote.movie?.id===companion.movie.id && !searchOpen && !unsafeMenu && !supportOpen && !suggesting
  useEffect(()=>{ if(!companion?.finished) setMiniRating(true) },[companion?.finished])
  useEffect(() => { let current = true; api?.conceal(miniVisible?'finale':overlay || unsafeMenu).then(image => { if (current) setRemoteStill(image) }).catch(() => {}); return () => { current = false } }, [overlay, unsafeMenu, miniVisible])
  useEffect(() => { const opened = new Map<string,boolean>(); const listener = (event: Event) => { const d = (event as CustomEvent).detail; if (d.open) opened.set(d.id,d.nativeSafe===true); else opened.delete(d.id); setSelectOpen(opened.size>0); setUnsafeMenu([...opened.values()].some(safe=>!safe)) }; window.addEventListener('kadr:select-open',listener); return ()=>window.removeEventListener('kadr:select-open',listener) }, [])
  useEffect(() => {
    const slot = remoteSlot.current
    if (!slot || !remote) return
    let previous = '', frame = 0
    const sync = () => {
      const rect = slot.getBoundingClientRect()
      const [x, y, width, height] = [rect.x, rect.y, rect.width, rect.height].map(Math.round)
      const dimensions = `${x}:${y}:${width}:${height}`
      if (previous === dimensions) return
      previous = dimensions
      api?.bounds({ x, y, width, height }).catch(() => { if (previous === dimensions) previous = '' })
    }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(sync) }
    const observer = new ResizeObserver(schedule)
    observer.observe(slot)
    window.addEventListener('resize', schedule)
    sync()
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('resize', schedule) }
  }, [remote?.id, pageActive])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (supportOpen || suggesting) return
      if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); const address = document.querySelector<HTMLInputElement>('.browser-address'); if (address) { address.focus(); address.select() } else { setVoiceOnOpen(false); setSearchDraft(query); setSearchOpen(true) } }
      if (e.key === 'Escape' && !e.defaultPrevented && !selectOpen && !document.querySelector('dialog[open]')) { e.preventDefault(); closePage() }
      if (e.altKey && ['ArrowLeft','ArrowRight'].includes(e.key) && !document.querySelector('dialog[open]')) { e.preventDefault(); if (e.key === 'ArrowLeft' && pageActive) closePage(); else { (e.key === 'ArrowLeft' ? back : forward)(); if (state.active) void api?.home() } }
      if(remote?.kind==='player'&&!overlay&&!selectOpen&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&(e.code==='KeyF'||e.key.toLowerCase()==='f')&&!(e.target instanceof HTMLElement&&e.target.closest('input,textarea,[contenteditable="true"]'))) { e.preventDefault(); if(!e.repeat)api?.window('fullscreen') }
    }
    window.addEventListener('keydown', keys); return () => window.removeEventListener('keydown', keys)
  }, [suggesting,supportOpen,remote?.kind,overlay,selectOpen,detail,companion,settingsOpen,tasteOpen,profileOpen,back,forward,state.active,query])

  const go = (next: Section, instant = false) => {
    setPlanTab(''); setLibraryTerm(''); clearPages(); setNavigationInstant(instant); setSection(next)
    if (state.active) perform(() => api!.home())
  }
  const all = useMemo(() => {
    const merged = new Map<number, Movie>()
    for (const movie of [...picks.movies, ...movies.films, ...movies.series, ...Object.values(browse).flatMap(feed => feed.movies), ...state.favorites, ...state.history]) {
      const previous = merged.get(movie.id)
      merged.set(movie.id, { ...previous, ...movie, cover: movie.cover || previous?.cover || '', poster: movie.poster || previous?.poster || '', posterAlternates: movie.posterAlternates?.length ? movie.posterAlternates : previous?.posterAlternates, country: movie.country || previous?.country, premiereDate: movie.premiereDate || previous?.premiereDate })
    }
    return [...merged.values()]
  }, [picks.movies,movies,browse,state.favorites,state.history])
  const findMovie = (id: number, type: 'film' | 'series', title?: string) => all.find(m => m.id === id) || remoteResults.movies.find(m => m.id === id) || manualMovie(id, type, title)
  const showDetails = useCallback((movie: Movie) => { setSearchOpen(false); setPanelHistory([]); setCompanion(null); setDetail(movie) }, [])
  const watch = async (movie: Movie) => {
    if (!api || launching.current) return
    if (parkedPlayer?.movie?.id===movie.id) {setSearchOpen(false);activateTab(parkedPlayer.id);return}
    launching.current = true
    setWatching(movie); setSearchOpen(false)
    try {
      await api.watch(movie)
      associations.played(movie)
      setCompanion(previous => previous?.finished ? null : previous)
      setDetail(previous => previous?.id === movie.id ? null : previous)
      setPanelHistory(previous => previous === panelHistory ? [] : previous)
    }
    catch (e) { notify((e as Error).message) }
    finally { launching.current = false; setWatching(null) }
  }
  const requestWatch = (movie: Movie) => { void watch(movie) }
  const search = (e: FormEvent) => {
    e.preventDefault(); const value = searchDraft.trim(); if (!value) return
    const info = getContent(value)
    if (info) { beginSearch(value); showDetails(findMovie(info.id, info.type)); return }
    if (/^[1-9]\d{0,11}$/.test(value)) { beginSearch(value); showDetails(findMovie(Number(value), 'film')); return }
    if (isExternalTitleQuery(value)) { beginSearch(value); return }
    if (/^https?:\/\//i.test(value)) { setSearchOpen(false); perform(() => api!.open(value)); return }
    beginSearch(value)
  }
  const overview = useMemo(() => mixFeeds(movies.films, movies.series), [movies])
  const newReleases = section === 'new'
  const minimumYear = year === 'all' ? undefined : Number(year)
  const chronologicalFeed = minimumYear !== undefined && (section === 'films' || section === 'series')
  const browseOptions: BrowseOptions = {
    minYear: minimumYear ?? (newReleases ? catalogYear : undefined),
    order: newReleases || chronologicalFeed || sort === 'year' ? 'year' : 'date',
  }
  const selectedFeeds: FeedType[] = newReleases
    ? filter === 'all' ? ['films', 'series'] : [filter]
    : [section === 'series' ? 'series' : 'films']
  const browseFeeds = selectedFeeds.map(type => ({ type, ...(browse[browseKey(type, browseOptions)] ?? BROWSE_EMPTY) }))
  const firstFeed = browseFeeds[0].movies, secondFeed = browseFeeds[1]?.movies
  const feedMovies = useMemo(() => secondFeed ? mixFeeds(firstFeed, secondFeed) : firstFeed, [firstFeed, secondFeed])
  const viewer = useMemo(()=>({history:state.history,favorites:state.favorites,taste:state.taste,scores:state.scores}),
    [state.history,state.favorites,state.taste,state.scores])
  const queryResults = useMemo(() => query.trim()
    ? viewerSearch(all, [...(remoteResults.query === query.trim() ? remoteResults.movies : []), ...(searchOpen ? [] : associations.movies)], query, searchOpen ? [] : associations.learned, viewer) : [],
  [all, viewer, query, remoteResults, searchOpen, associations.movies, associations.learned])
  const collection = useMemo(()=>{
    const list=state.lists?.find(l=>l.name===selectedList)
    return list ? state.favorites.filter(m=>list.ids.includes(m.id)) : state.favorites
  },[selectedList,state.lists,state.favorites])
  const sourceMovies = query.trim()
    ? queryResults
    : section === 'search' ? [] : section === 'favorites' ? collection : section === 'history' ? state.history : section === 'home' || section === 'trending' ? overview : feedMovies
  const inLibrary=group==='library'&&!query.trim()
  const localTerm=inLibrary && !planTab ? libraryTerm.trim() : ''
  const unfilteredCount = sourceMovies.length
  const viewing = useViewingHistory(state.history)
  const { filtered, genres } = useMemo(() => {
    let visible = localTerm ? searchMovies(sourceMovies,localTerm) : sourceMovies
    if (viewing.hidden && !query.trim() && ['home','trending','new','films','series'].includes(section)) {
      visible = visible.filter(movie => !viewing.excluded.has(movie.id))
    }
    if (regions.length || excludedCountries.length) {
      const countries = new Map(all.filter(movie => movie.country).map(movie => [movie.id, movie.country]))
      visible = visible.filter(movie => {
        const country = movie.country || countries.get(movie.id)
        return matchesRegions(country, regions) && !excludesCountry(country, excludedCountries)
      })
    }
    if (minimumYear !== undefined) visible = visible.filter(movie => (movie.year ?? 0) >= minimumYear)
    if (filter !== 'all') visible = visible.filter(m => m.type === (filter === 'films' ? 'film' : 'series'))
    const genres = [...new Set(visible.flatMap(m => m.genres))].sort((a, b) => t(a.toLowerCase()).localeCompare(t(b.toLowerCase()), getLanguage()))
    if (genre !== 'Все жанры') visible = visible.filter(m => m.genres.includes(genre))
    if (sort === 'rating') visible = [...visible].sort((a, b) => (b.rating || 0) - (a.rating || 0))
    if (sort === 'year' && !['films', 'series'].includes(section)) visible = [...visible].sort((a, b) => (b.year || 0) - (a.year || 0))
    return { filtered: visible, genres }
  }, [localTerm,sourceMovies, all, viewing.hidden, viewing.excluded, section, query, regions, excludedCountries, minimumYear, filter, genre, sort, uiLanguage])
  const {data: audience} = useLive(true)
  const trending = useMemo(() => audience?.trending ?? [], [audience?.trending])
  const ranked = useMemo(() => !query.trim() && (section === 'home' || section === 'trending') && sort !== 'rating' && sort !== 'year'
    ? byTrend(filtered,trending) : filtered, [filtered, trending, query, section, sort])
  const homeBrowse = section === 'home' && !query.trim()
  const showHero = homeBrowse && forYou && genre === ALL_GENRES && filter === 'all'
  const feedback = useRecommendationFeedback(section==='home' && forYou && !query.trim() && !overlay && !remote && genre===ALL_GENRES && filter==='all')
  const ratingSources=useMemo(()=>[state.history,state.favorites,movies.series,picks.movies],[state.history,state.favorites,movies.series,picks.movies])
  const learned=useRatingProfile(state.scores,state.taste,feedback.savedVotes,ratingSources,profileReady && snapshot!==EMPTY)
  const finalePicks = Boolean(companion?.finished && !miniRating)
  const recommended = useMemo(() => {
    if (!showHero && !finalePicks) return []
    const pool = finalePicks ? picks.movies : [...picks.movies, ...movies.films.slice(0, 30), ...movies.series.slice(0, 30)]
    return recommendations(pool.filter(movie => !viewing.excluded.has(movie.id) && movie.poster && !excludesCountry(movie.country, excludedCountries)), state.history, state.favorites, picks.seed, picks.seen, state.taste, learned, feedback.profile)
  }, [showHero, finalePicks, viewing.excluded, picks.movies, movies.films, movies.series, state.history, state.favorites, picks.seed, picks.seen, state.taste, learned, excludedCountries, feedback.profile])
  const rejected = useMemo(()=>new Set(feedback.profile.filter(v=>v.value<0).map(v=>v.id)),[feedback.profile])
  // A backdrop must be a backdrop, never a portrait poster enlarged to 1100px.
  const {heroMovies, heroIds, shelfMovies} = useMemo(() => {
    if (!showHero) return { heroMovies: [], heroIds: new Set<number>(), shelfMovies: [] }
    const reservedForShelf = new Set(recommended.slice(-12).map(movie => movie.id))
    const heroMovies = [...new Map([...recommended, ...movies.films.slice(0, 30)]
      .filter(movie => movie.cover && !viewing.excluded.has(movie.id) && !reservedForShelf.has(movie.id) && !badCovers.has(movie.id) &&
        !rejected.has(movie.id) && !learned[movie.id] && allowedSuggestion(movie, state.taste) && !excludesCountry(movie.country, excludedCountries))
      .map(movie => [movie.id, movie])).values()].slice(0, 8)
    const heroIds = new Set(heroMovies.map(movie => movie.id))
    return { heroMovies, heroIds, shelfMovies:recommended.filter(movie => !heroIds.has(movie.id)).slice(0, 12) }
  }, [showHero, recommended, rejected, movies.films, viewing.excluded, badCovers, learned, state.taste, excludedCountries])
  const hero = heroMovies[heroIndex % Math.max(1, heroMovies.length)]
  const ambientMovies = useMemo(() => detail
    ? [detail]
    : homeBrowse && forYou
      ? [hero, ...recommended.slice(0, 7), ...ranked.slice(0, 7)]
      : ranked.length ? ranked.slice(0, 12) : recommended.slice(0, 8),
    [detail, homeBrowse, forYou, hero, recommended, ranked])
  const communityMovies = useMemo(() => !showHero ? [] : communityPicks(all, community.titles.map(item => item.movie), trending).filter(movie =>
    !viewing.excluded.has(movie.id) && allowedSuggestion(movie, state.taste, false) && !excludesCountry(movie.country, excludedCountries)).slice(0,12),
    [showHero, all, community.titles, trending, viewing.excluded, state.taste, excludedCountries])
  const hasPersonalScores = Boolean(Object.keys(state.scores).length || state.taste.liked.length || state.taste.disliked.length)
  const exposure=JSON.stringify([...(hero?[hero.id]:[]),...shelfMovies.map(m=>m.id)])
  useEffect(()=>{
    if(!showHero||!startupDone||remote||query||overlay||picks.loading||!picks.movies.length)return
    let timer:ReturnType<typeof setTimeout>|undefined
    const mark=()=>{clearTimeout(timer);if(!document.hidden)timer=setTimeout(()=>{if(!document.hidden)api?.recommendationsSeen(JSON.parse(exposure)).catch(()=>{})},800)}
    document.addEventListener('visibilitychange',mark);window.addEventListener('focus',mark);mark()
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',mark);window.removeEventListener('focus',mark)}
  },[showHero,startupDone,exposure,remote?.id,section,query,overlay,picks.loading,picks.movies.length])
  useEffect(() => {
    if (!forYou || filter !== 'all' || genre !== ALL_GENRES || !startupDone || !state.motion || heroPaused || searchOpen || pageActive || remote || section !== 'home' || query || heroMovies.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => { if (!document.hidden && (document.querySelector('.hero-image')?.getBoundingClientRect().bottom ?? 0) > 100) setHeroIndex(i => i + 1) }, 10000)
    return () => clearInterval(timer)
  }, [startupDone, state.motion, heroPaused, searchOpen, pageActive, remote?.id, section, query, genre, forYou, filter, heroMovies.length])
  const popularSection = section === 'home' || section === 'trending'
  const isCatalog = ['home', 'trending', 'new', 'films', 'series'].includes(section) || Boolean(query.trim())
  const filtersActive = filter !== 'all' || year !== 'all' || genre !== ALL_GENRES || regions.length > 0
  const enUI = getLanguage() === 'en'
  const searchingCatalog = section === 'search' && Boolean(query.trim())
  const browseError = browseFeeds.map(feed => feed.error).filter(Boolean).join(' ')
  const catalogError = !isCatalog ? '' : searchingCatalog ? indexError : popularSection
    ? [errors.films && t("Фильмы: {0}", errors.films), errors.series && t("Сериалы: {0}", errors.series)].filter(Boolean).join(' ')
    : browseError
  const catalogLoading = isCatalog && (searchingCatalog ? indexing : popularSection ? loading.films || loading.series : browseFeeds.some(feed => feed.loading))
  const searchNextPage = remoteResults.query === query.trim() ? remoteResults.nextPage : null
  const popularFeeds: FeedType[] = ['films', 'series']
  const readyPopular = popularFeeds.filter(type => more[type] && !loading[type] && !errors[type])
  const readyBrowse = browseFeeds.filter(feed => feed.nextPage && !feed.loading && !feed.error)
  const nextCatalogPage = !isCatalog ? undefined : searchingCatalog
    ? !indexing && !indexError && searchNextPage ? String(searchNextPage) : undefined
    : popularSection
      ? readyPopular.map(type => `${type}:${pages[type] + 1}`).join('|')
      : readyBrowse.map(feed => `${feed.type}:${feed.nextPage}`).join('|')
  const loadMore = (retryFailed = false) => {
    if (searchingCatalog) {
      const page = retryFailed ? failedSearchPage.current : searchNextPage
      if (page && !indexing) void buildSearchIndex(page)
    } else if (popularSection) {
      const feeds = retryFailed ? popularFeeds.filter(type => errors[type] && !loading[type]) : readyPopular
      for (const type of feeds) void loadPage(type, pages[type] + 1)
    } else {
      const feeds = retryFailed ? browseFeeds.filter(feed => feed.error && !feed.loading) : readyBrowse
      for (const feed of feeds) {
        if (feed.nextPage) void loadBrowse(feed.type, feed.nextPage, browseOptions)
      }
    }
  }
  useConnectionRetry(`films:${pages.films}`, Boolean(errors.films), loading.films, () => void loadPage('films', pages.films + 1))
  useConnectionRetry(`series:${pages.series}`, Boolean(errors.series), loading.series, () => void loadPage('series', pages.series + 1))
  useConnectionRetry(activeQuery, Boolean(activeQuery.trim() && indexError), indexing, () => void buildSearchIndex(failedSearchPage.current))
  useConnectionRetry(JSON.stringify([selectedFeeds, browseOptions]), isCatalog && !popularSection && !searchingCatalog && Boolean(browseError),
    browseFeeds.some(feed => feed.loading), () => {
      for (const feed of browseFeeds) {
        if (feed.error && feed.nextPage) void loadBrowse(feed.type, feed.nextPage, browseOptions)
      }
    })
  const homeLibraryId = 'home-library'
  // Match the main process catalogue cache. Keep loaded pages on screen during revalidation.
  const lastHomeFetch = useRef(Date.now())
  useEffect(() => {
    if (!api || !startupDone || !homeBrowse || remote || overlay) return
    let alive = true, fetching = false
    const refresh = async (force = false) => {
      if (fetching || document.hidden || !navigator.onLine || busy.current.size) return
      if (!force && Date.now() - lastHomeFetch.current < 900_000) return
      const viewport = document.querySelector('.catalog-content')
      if (viewport && viewport.scrollTop > 10) return
      fetching = true
      const pages = await Promise.allSettled([api.catalog('films',1), api.catalog('series',1)])
      fetching = false
      if (!alive || document.hidden || (viewport && viewport.scrollTop > 10)) return
      const [films, series] = pages.map(page => page.status === 'fulfilled' ? page.value.movies : [])
      if (!films.length && !series.length) return
      lastHomeFetch.current = Date.now()
      startTransition(() => setMovies(previous => ({
        films: refreshCatalogHead(previous.films, films),
        series: refreshCatalogHead(previous.series, series),
      })))
    }
    const resume = () => void refresh()
    const reconnect = () => void refresh(true)
    resume()
    const timer = setInterval(resume, 60_000)
    window.addEventListener('focus', resume)
    window.addEventListener('online', reconnect)
    document.addEventListener('visibilitychange', resume)
    return () => {
      alive = false
      clearInterval(timer)
      window.removeEventListener('focus', resume)
      window.removeEventListener('online', reconnect)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [startupDone, homeBrowse, remote, overlay])
  const visible = useMemo(() => {
    if (!showHero) return ranked
    const displayed = new Set([...heroIds, ...shelfMovies.map(movie => movie.id), ...communityMovies.map(movie => movie.id)])
    return ranked.filter(movie => !displayed.has(movie.id) && allowedSuggestion(movie, state.taste))
  }, [showHero, ranked, heroIds, shelfMovies, communityMovies, state.taste])
  const favoriteIds = useMemo(() => new Set(state.favorites.map(movie => movie.id)), [state.favorites])
  const toggleFavorite = useCallback((movie: Movie) => perform(() => api!.favorite(movie)), [perform])
  const closeSearch = () => { setSearchOpen(false); requestAnimationFrame(() => { document.querySelector<HTMLButtonElement>('.global-search-launch')?.focus({preventScroll:true}) }) }
  const searchSuggestions = useMemo(() => {
    if (!searchOpen) return []
    const term = searchDraft.trim()
    const suggestions = term
      ? viewerSearch(all, [...(remoteResults.query === term ? remoteResults.movies : []), ...associations.movies], searchDraft, associations.learned, viewer)
      : quickAccess([state.history, state.favorites], viewing.excluded, Infinity)
    return suggestions.filter(movie => !excludesCountry(movie.country, excludedCountries))
  }, [all, viewer, searchDraft, searchOpen, remoteResults, associations.movies, associations.learned, excludedCountries, state.history, state.favorites, viewing.excluded])
  const chooseSearch = (movie: Movie) => { associations.select(movie); if (searchDraft.trim()) beginSearch(searchDraft); else if (state.active) void api?.home(); showDetails(movie) }


  const clearPages = () => { setPanelHistory([]); setDetail(null); setCompanion(null) }
  const activateTab = (id: string) => { clearPages(); perform(() => api!.tab(id)) }
  const closePage = () => { if (detail) setDetail(null); else if (companion) setCompanion(null); else if (panel) backPanel() }
  const openCompanion = (movie: Movie) => {
    const request = api?.episodeEnded()
    setCompanion({ movie, episodeEnded: false, finished: false })
    void request?.then(episodeEnded => setCompanion(previous => previous?.movie.id === movie.id && !previous.finished ? { ...previous, episodeEnded } : previous)).catch(() => {})
  }
  const openProfile = () => openPanel('profile')
  const openSettings = () => { setUpdateFocus(0); setCommunityFocus(0); openPanel('settings') }
  const openTaste = () => openPanel('taste')
  const goGroup = (next: NavigationGroup, instant = false) => { setPlanTab(''); setLibraryTerm(''); clearPages(); setNavigationInstant(instant); navigateGroup(next); if (state.active) perform(() => api!.home()) }
  const closePlayer = (tab:RemoteTab) => perform(()=>tab.kind==='player'
    ? dockPlayer(tab,()=>{clearPages();setSection('home')},state.motion)
    : api!.closeTab(tab.id))
  const openSearch = (voice = false) => {
    setVoiceOnOpen(voice)
    setSearchDraft(query)
    setSearchOpen(true)
  }
  const beginSearch = (text: string, format: 'all' | 'films' | 'series' = 'all') => { clearPages(); startSearch(text, format); setSearchOpen(false); if (state.active) perform(() => api!.home()) }
  const [filterPanel, setFilterPanel] = useState<string | null>(null)
  const filtersOpen = filterPanel === section
  const hasTools = section !== 'home' && section !== 'releases' && (unfilteredCount > 0 || isCatalog)
  const filterCount = Number(year !== 'all') + Number(filter !== 'all') + Number(genre !== 'Все жанры') + Number(regions.length > 0 || excludedCountries.length > 0)
  const filterActions = <div className="catalog-filter-actions">
            {section === 'history' && !query.trim() && state.history.length > 0
              ? null
              : !newReleases && (unfilteredCount > 0 || section === 'films' || section === 'series') && <div className="catalog-tools">
                <Select label={t("Сортировка")} value={chronologicalFeed && sort === 'popular' ? 'year' : sort} onChange={setSort} options={[
                  ...(!chronologicalFeed ? [{ value: 'popular', label: query.trim() ? t("По соответствию") : section === 'favorites' ? t("По добавлению") : section === 'films' || section === 'series' ? t("По обновлению") : t("По популярности") }] : []),
                  { value: 'rating', label: t("По рейтингу") },
                  { value: 'year', label: t("Сначала новые") },
                ]}/>
              </div>}
            {isCatalog && <CatalogLayoutToggle value={catalogLayout} change={value => { setCatalogLayout(value); localStorage.setItem('nova.catalog-layout', value) }}/>}
          </div>
  const plan=group==='library'&&!query.trim()?planTab:''
  const sectionLinks = section === 'releases' ? <PremiereNavigation value={releaseTab} change={(value, instant)=>{setNavigationInstant(instant);setReleaseTab(value)}} count={state.releases.length} instant={navigationInstant}/> : group === 'catalog' ? <SectionNavigation section={section} navigate={go} instant={navigationInstant}/> : null
  const rail=inLibrary?<LibraryRail active={plan||(section==='history'?'history':'favorites')} saved={state.favorites.length} recent={state.history.length} taste={openTaste}
    change={value=>{if(value==='history'||value==='favorites')go(value);else {go('favorites');setPlanTab(value)}}}/>:undefined
  const libraryTitle=plan==='time'?(enUI?'By duration':'По времени'):plan==='calendar'?(enUI?'Episode calendar':'Календарь серий'):section==='history'?t('Недавнее'):t('Коллекция')
  const localNavigation = (sectionLinks || (inLibrary&&!plan&&hasTools)) ? <div className="library-bar">
    {sectionLinks}
    {inLibrary && <FindInLibrary value={libraryTerm} change={setLibraryTerm} recent={section==='history'}/>}
    {hasTools && !plan && <div className="library-tools">
      <button type="button" className="library-toggle quiet-button" aria-expanded={filtersOpen}
        onClick={() => setFilterPanel(filtersOpen ? null : section)}>
        <Settings2 size={16}/>{getLanguage() === 'en' ? 'Filters' : 'Фильтры'}{filterCount > 0 && <span className="filter-count">{filterCount}</span>}
      </button>
      {filterActions}
    </div>}
  </div> : sectionLinks
  const [lastRated,setLastRated] = useState<Movie|null>(null)
  const source = useMemo(()=>{
    if(companion) return !companion.finished || !miniRating ? companion.movie : undefined
    if(detail) return state.scores[detail.id]?.value>=7 ? state.scores[detail.id].movie : undefined
    return showHero && !remote && !pageActive ? likedSource(viewer,lastRated) : undefined
  },[companion,miniRating,detail,viewer,lastRated,showHero,!!remote,pageActive])
  const similar = useMemo(()=>source ? similarPicks(source,
    all.filter(m=>!excludesCountry(m.country,excludedCountries) && !learned[m.id]),
    {...viewer,skip:rejected}) : [],[source,all,excludedCountries,learned,viewer,rejected])
  const similarShelf = source && <SimilarShelf key={source.id} source={source} items={similar} open={showDetails}/>
  const likedFinale = !!companion && state.scores[companion.movie.id]?.value>=7
  const next = companion?.finished && !miniRating ? (likedFinale ? similar[0]?.movie : undefined)
    ?? recommended.find(movie => movie.id !== companion.movie.id && !movie.completed) : undefined
  const scoreMovie = (movie:Movie,value:number)=>perform(()=>api!.scoreTitle(movie,value).then(()=>{
    if(value>=7)setLastRated(movie)
    goal('rate')
  }))
  const pageView = companion?.finished ? <WatchFinale more={likedFinale && source && similar.length>1 ?
    <SimilarShelf source={source} items={similar.slice(1)} open={showDetails}/> : null} reject={companion.detected ? ()=>{perform(()=>api!.rejectCredits(companion.movie.id));setCompanion(null)} : undefined} season={companion.season} final={companion.final} mini={!!miniVisible} showMini={setMiniRating} key={companion.movie.id} movie={companion.movie} next={next} still={remoteStill}
    score={state.scores?.[companion.movie.id]?.value} saved={Boolean(next && favoriteIds.has(next.id))} busy={watching !== null} suspended={searchOpen || unsafeMenu}
    rate={value => scoreMovie(companion.movie,value)} favorite={toggleFavorite} watch={requestWatch} close={() => setCompanion(null)}/>
    : companion ? <PageFrame title={companion.movie.title} parent={t('Плеер')} back={()=>setCompanion(null)}>
    <h1 data-page-heading className="watch-extras-title" tabIndex={-1}>{companion.movie.title}</h1>
    <WatchExtras key={companion.movie.id} {...companion} pool={all}
      finish={() => perform(async () => { await api!.finishSeries(companion.movie.id); setCompanion(current => current?.movie.id === companion.movie.id ? { ...current, finished: true } : current) })}
      open={(id,title)=>showDetails(findMovie(id, 'film', title))}>
      {similarShelf}
    </WatchExtras>
  </PageFrame> : detail ? <PageFrame title={detail.title} parent={tasteOpen ? t("Мои оценки") : t(names[section])} back={()=>setDetail(null)}><MovieDetails score={state.scores[detail.id]?.value} scoreMovie={scoreMovie} key={detail.id} initial={detail} progress={state.history.find(movie => movie.id === detail.id)} saved={favoriteIds.has(detail.id)} followed={state.releases.some(m=>m.id===detail.id)} busy={watching!==null} close={()=>setDetail(null)} watch={requestWatch} favorite={toggleFavorite} follow={m=>perform(()=>api!.followRelease(m))} notify={notify} taste={state.taste} rate={(m,a)=>perform(()=>api!.rateMovie(m,a))} shareConfigured={Boolean(state.community?.configured)} sharePending={Boolean(state.community?.pending)}/>{similarShelf}</PageFrame>
    : tasteOpen ? <PageFrame title={t("Мои оценки")} parent={t('Моя NOVA')} back={backPanel}><TasteDialog taste={state.taste} scores={state.scores} scoreTitle={(id,value)=>api!.scoreTitle(id,value)} detail={setDetail} rate={(m,a)=>api!.rateMovie(m,a)} clearGenre={g=>api!.tasteGenres(state.taste.genres,state.taste.blockedGenres.filter(genre=>genre!==g))}/></PageFrame>
    : settingsOpen ? <PageFrame title={t("Настройки")} parent={t('Моя NOVA')} back={backPanel}><SettingsDialog navStyle={navStyle} changeNavStyle={value=>{setNavStyle(value);localStorage.setItem("nova.nav-style",value)}} state={state} update={update} updateFocus={updateFocus} communityFocus={communityFocus} changeCommunity={async value => {
      const enabled = await api!.setCommunityConsent(value)
      if (enabled) notify(t('Обмен оценками включён. Его можно отключить в настройках.'), { label: t('Настройки'), run: openCommunity })
    }} languageMode={languageMode} changeLanguage={changeLanguage} changeMotion={value=>changeToggle('motion', value)} changeBackground={value=>changeToggle('glassBackground', value)}/></PageFrame>
    : profileOpen ? <PageFrame title={t("Профиль")} parent="" back={backPanel}><ProfilePage summary={<ViewingHistory data={viewing} english={getLanguage() === 'en'}/>} state={state} save={patch=>api!.updateProfile(patch)} collection={()=>go('favorites')} history={()=>go('history')} taste={openTaste} settings={openSettings}/></PageFrame>
    : null
  const availableUpdate = update.phase === 'ready' || update.phase === 'downloading' || update.phase === 'external' ? update : null
  const updateKey = availableUpdate && `${availableUpdate.version}:${availableUpdate.phase}`
  const hasOpenTabs = Boolean(remote && !pageActive && (remote.kind === 'site' || state.tabs.length > 1))
  const updateTitle = availableUpdate && t(availableUpdate.phase === 'ready' ? 'NOVA {0} готова к установке' : 'Доступна версия {0}', availableUpdate.version)

  return <div className={`app kadr-topnav${companion?.finished ? ' post-playback' : ''}${state.immersive && (!overlay || companion?.finished) && !unsafeMenu ? ' player-immersive' : ''}`} data-theme={state.theme} data-nav-style={navStyle} data-navigation-instant={navigationInstant} data-search-open={searchOpen} data-has-player={Boolean(remote && !pageView)}>
    <Audience platform="windows"/>
    <FilmMenu state={state} details={showDetails} save={toggleFavorite} score={scoreMovie} rate={(movie,action)=>perform(()=>api!.rateMovie(movie,action))}/>
    <Presence platform="windows" movie={remote?.kind === "player" && !companion?.finished ? state.history.find(m => m.id === remote.movie?.id) : undefined}/>
    <div className="window-bar global-caption">
      {api && state.customCaption && !state.fullscreen && <div className="caption-actions" data-collapsed={captionCollapsed}
        role="group" aria-label={t('Управление окном')}>
        <button type="button" className="caption-toggle" aria-expanded={!captionCollapsed} aria-controls="caption-controls"
          aria-label={t(captionCollapsed ? 'Показать кнопки окна' : 'Скрыть кнопки окна')}
          onClick={() => setCaptionCollapsed(collapsed => !collapsed)}>
          <ChevronLeft size={14} aria-hidden="true"/>
        </button>
        <div className="caption-controls" id="caption-controls" inert={captionCollapsed} aria-hidden={captionCollapsed}>
          <button type="button" aria-label={t('Свернуть окно')} onClick={() => perform(() => api.window('minimize'))}>
            <Minus size={14} aria-hidden="true"/>
          </button>
          <button type="button" aria-label={t(state.maximized ? 'Восстановить окно' : 'Развернуть окно')} onClick={() => perform(() => api.window('maximize'))}>
            {state.maximized ? <Copy size={12} aria-hidden="true"/> : <Square size={12} aria-hidden="true"/>}
          </button>
          <button type="button" className="caption-close" aria-label={t('Закрыть окно')} onClick={() => perform(() => api.window('close'))}>
            <X size={15} aria-hidden="true"/>
          </button>
        </div>
      </div>}
    </div>
    <div className="app-backdrop" data-home={Boolean(homeBrowse && !pageView && !remote)} data-tabs={hasOpenTabs} inert={!startupDone}>
    <AmbientArtwork className="reference-backdrop" movies={remote?.kind === 'player' && !pageActive ? [remote.movie] : ambientMovies} hold={settingsOpen || profileOpen}
      player={remote?.kind === 'player' && !pageActive && !state.immersive ? remote : undefined}/>
    <AppNavigation suggest={()=>setSuggesting(true)} support={() => setSupportOpen(true)} state={state} group={panel||remote?null:group} pageKey={`${panel||''}:${detail?.id||''}:${section}:${remote?.id||''}`} instant={navigationInstant} navigate={goGroup} search={() => openSearch()} voiceSearch={() => openSearch(true)} searchAnchor={searchAnchor} settings={openSettings} updateTitle={updateTitle ?? undefined} updateVersion={availableUpdate?.version} openUpdates={openUpdates} taste={openTaste} editProfile={openProfile} history={()=>go('history')} theme={origin=>toggleTheme(origin, !remote || pageActive)} details={showDetails} readNotices={id=>perform(()=>api!.readReleases(id))} dismissNotices={ids=>perform(()=>api!.dismissReleaseNotices(ids))} activateTab={activateTab}/>
    {preview && !overlay && <div className="player-preview">
      <button type="button" className="player-preview-resume"
        aria-label={t('Вернуться к просмотру «{0}»', preview.title)} onClick={() => parkedPlayer ? activateTab(parkedPlayer.id) : preview.movie && requestWatch(preview.movie)}>
        <span className="player-preview-art" aria-hidden="true">
          {preview.movie ? <MoviePoster key={preview.movie.id} movie={preview.movie} lazy={false} decorative/> : <Film size={24}/>}
        </span>
        <span className="player-preview-copy">
          <strong>{preview.title}</strong>
          <span>{t('Продолжить просмотр')}</span>
        </span>
        <ArrowRight size={19}/>
      </button>
      <button type="button" className="player-preview-close" aria-label={t('Закрыть плеер «{0}»', preview.title)} onClick={() => perform(()=>dockPlayer(preview,()=>go("home"),state.motion))}><X size={16}/></button>
    </div>}

    <div className="workspace" data-tabs={hasOpenTabs}>
      {hasOpenTabs && remote && <OpenTabs tabs={state.tabs} active={remote.id} select={activateTab} close={id=>{const tab=state.tabs.find(item=>item.id===id); if(tab)closePlayer(tab)}}/>}

      {pageView ? <Suspense fallback={<div role="status" aria-busy="true">{t("Загрузка…")}</div>}>{pageView}</Suspense> : remote ? <div className="remote-container" data-kind={remote.kind}>
        {remote.kind === 'site' ? <BrowserToolbar tab={remote} onNavigate={(action, address) => perform(() => api!.navigate(action, address))} onWatch={() => remote.detected && showDetails(findMovie(remote.detected.id, remote.detected.type, remote.title))} watching={watching !== null} /> : <PlaybackToolbar tab={remote} onInfo={()=>setInfoTab(remote.id)} onDetails={() => remote.kind==='player' ? go('home') : remote.movie ? showDetails(remote.movie) : perform(() => api!.home())} onRelated={() => remote.movie && openCompanion(remote.movie)} onProvider={provider => perform(() => api!.provider(provider, -1))} onNavigate={action => perform(() => api!.navigate(action))} onClose={state.tabs.length === 1 ? () => closePlayer(remote) : undefined}/>}
        {remote.error && <div className="remote-error" role="status"><Info size={16} /><span>{t(remote.error)}</span><button onClick={() => perform(() => api!.navigate('reload'))}>{t("Повторить")}</button></div>}
        <div className="remote-slot" ref={remoteSlot}>{remoteStill && <img className="remote-still" src={remoteStill} alt="" />}</div>
      </div> : <CatalogScene rail={rail} title={section === 'home' ? undefined : section === 'search' ? t("Результаты поиска") : newReleases ? t("Новинки") : group === 'catalog' ? t("Каталог") : group === 'library' ? libraryTitle : t("Скоро в NOVA")} anchorVersion={isCatalog ? visible.length : undefined} pageCursor={startupDone && !overlay && !unsafeMenu ? nextCatalogPage : undefined} loadNext={loadMore} subtitle={undefined} sectionKey={section === 'releases' ? section + releaseTab : plan||section} instant={navigationInstant} viewKey={catalogViewKey + (section === 'releases' ? releaseTab : plan)} positions={catalogPositions.current} navigation={localNavigation}
        homeTools={homeBrowse ? <>
          <GlassButton type="button" className="home-tool" aria-controls={homeLibraryId}
            aria-expanded={!state.sidebarCollapsed} aria-label={t(state.sidebarCollapsed ? 'Показать боковую панель' : 'Свернуть боковую панель')}
            onClick={()=>api && perform(()=>api.sidebar())}>
            <Menu size={20} aria-hidden="true"/>
          </GlassButton>
          <HomeGenres genres={genres} selected={forYou || filter !== 'all' ? '' : genre} select={value => {
            setForYou(false); setFilter('all'); setGenre(value)
          }} arrows leading={<button type="button" aria-pressed={forYou} onClick={()=>{
              setForYou(true); setFilter('all'); setGenre(ALL_GENRES)
            }}>{t('Для вас')}</button>} formats={(['films','series'] as const).map(type=><button type="button" key={type}
              aria-pressed={!forYou && filter === type} onClick={()=>{
                setForYou(false); setFilter(type); setGenre(ALL_GENRES)
              }}>{t(type === 'films' ? 'Фильмы' : 'Сериалы')}</button>)}/>
        </> : undefined}
        homeLibraryCompact={homeBrowse && state.sidebarCollapsed}
        homeLibrary={homeBrowse ? <HomeLibrary reminder={<RateLater history={state.history} scores={state.scores} rate={scoreMovie}/>} id={homeLibraryId} compact={state.sidebarCollapsed}
          expand={() => api && perform(() => api.sidebar(false))} favorites={state.favorites} details={showDetails}
          history={state.history} choices={state.playbackChoices} watch={requestWatch} busy={watching}/> : undefined}>
        {section === 'releases' && !query.trim() ? <UpcomingPage scores={learned} votes={feedback.profile} selectedTab={releaseTab} onTabChange={setReleaseTab} hideNavigation taste={state.taste} history={state.history} favorites={state.favorites} items={state.releases} follow={m => api!.followRelease(m)} remove={id => api!.unfollowRelease(id)} check={() => api!.checkReleases()} detail={showDetails} /> : plan && api ? <WatchPlan selected={plan} pool={all} history={state.history} saved={state.favorites} scores={learned} taste={state.taste} votes={feedback.profile} open={showDetails} load={api.shortFilms}/> : <>
        {section === 'favorites' && !localTerm && !query.trim() && <ResumeShelf history={state.history} watch={requestWatch} busy={watching}/>}
        {showHero && <>
          <h1 className="visually-hidden home-title">{t("Обзор")}</h1>
          {hero ? <div className="home-promos" data-secondary={heroMovies.length > 1}><section className="hero" aria-label={hero.title} onMouseEnter={() => setHeroPaused(true)} onMouseLeave={() => setHeroPaused(false)} onFocusCapture={() => setHeroPaused(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setHeroPaused(false) }}>
            <img key={hero.id} className="hero-image" src={hero.cover} alt="" onLoad={e => { if (e.currentTarget.naturalWidth / e.currentTarget.naturalHeight < 1.3) setBadCovers(p => new Set([...p, hero.id])) }} onError={() => setBadCovers(p => new Set([...p, hero.id]))} />
            <div className="hero-shade" />
          <div className="hero-copy"><h2 key={hero.id} className="heading-2">{hero.title}</h2><div key={`meta-${hero.id}`} className="hero-meta">{hero.rating && <span className="rating-text">{hero.rating.toFixed(1)} {t("КП")}</span>}<span>{hero.year}</span><span>{hero.genres.slice(0, 2).map(genreLabel).join(', ')}</span>{hero.age && <span className="age">{hero.age}+</span>}</div>{hero.original && <p>{hero.original}</p>}<div className="hero-actions"><button className="hero-details" disabled={watching !== null} aria-busy={watching === hero.id} onClick={() => requestWatch(hero)}>{watching === hero.id ? <i className="watch-spinner" aria-hidden="true"/> : <svg className="hero-play" width="13" height="14" viewBox="0 0 15 16" fill="currentColor" aria-hidden="true"><path d="M1 2Q1 0 3 1L14 7Q15.5 8 14 9L3 15Q1 16 1 14Z"/></svg>}{t("Смотреть")}</button><button className="home-hero-info" title={t("Подробнее")} aria-label={t("Подробнее")} onClick={() => showDetails(hero)}><Info size={18}/></button><button title={favoriteIds.has(hero.id) ? t("Убрать из коллекции") : t("В коллекцию")} aria-pressed={favoriteIds.has(hero.id)} className={`save-button ${favoriteIds.has(hero.id) ? 'saved' : ''}`} aria-label={favoriteIds.has(hero.id) ? t("Убрать из коллекции") : t("В коллекцию")} onClick={() => toggleFavorite(hero)}><Bookmark size={20} fill={favoriteIds.has(hero.id) ? 'currentColor' : 'none'} /></button></div></div>
            {heroMovies.length > 1 && <div className="hero-pagination" role="group" aria-label={getLanguage()==='en' ? 'Recommendations' : 'Рекомендации'}>
              <button type="button" aria-label={t("Предыдущая рекомендация")} onClick={() => setHeroIndex(i => (i - 1 + heroMovies.length) % heroMovies.length)}>
                <ChevronLeft size={18} strokeWidth={2.2} aria-hidden/>
              </button>
              <span className="hero-position" aria-atomic="true" aria-live={heroPaused ? 'polite' : 'off'}>
                <b>{heroIndex % heroMovies.length + 1}</b><span>/</span>{heroMovies.length}
              </span>
              <button type="button" aria-label={t("Следующая рекомендация")} onClick={() => setHeroIndex(i => (i + 1) % heroMovies.length)}>
                <NextSlide size={18} strokeWidth={2.2} aria-hidden/>
              </button>
            </div>}
          </section>{heroMovies.length > 1 && (() => {
            const next = heroMovies[(heroIndex + 1) % heroMovies.length]
            return <button type="button" className="home-secondary" title={next.title} onClick={()=>showDetails(next)}>
              <img src={next.cover} alt="" decoding="async" onError={()=>setBadCovers(old=>new Set([...old,next.id]))}/>
              <span><strong>{next.title}</strong><small>{[next.year, next.genres[0] && genreLabel(next.genres[0])].filter(Boolean).join(' · ')}</small></span>
              <ChevronRight size={18}/>
            </button>
          })()}</div> : loading.films ? <div className="hero-loading" aria-busy="true"><Clapperboard size={36} /><span>{t("Загружаем каталог")}</span></div> : null}
        </>}

        {showHero && !detail && !companion && similarShelf}
        {showHero && <RecommendationShelf loading={picks.loading} error={picks.error}
          description={hasPersonalScores ? t('По вашим просмотрам и оценкам') : state.history.some(movie => (movie.watchedSeconds || 0) >= 120) ? t('По тому, что вы смотрите') : t('Фильмы и сериалы для знакомства')}
          empty={t('Пока нет похожих фильмов и сериалов.')}
          refresh={() => { feedback.apply(); picks.refresh(true, JSON.parse(exposure)); setHeroIndex(0) }}>
          {shelfMovies.length > 0 && <MovieGrid eager={!startupDone} movies={shelfMovies} feedback={feedback.controls} favorites={favoriteIds} favorite={toggleFavorite} detail={showDetails}/>}
        </RecommendationShelf>}
        {showHero && (state.community?.configured || communityMovies.length > 0) && <RecommendationShelf community
          description={t('По оценкам и просмотрам зрителей NOVA')}
          loading={community.status === 'loading'}
          error={!communityMovies.length && community.status === 'error' ? t('Не удалось загрузить рейтинг сообщества. Можно повторить.') : ''}
          empty={t(community.titles.length ? 'Нет фильмов и сериалов по вашим фильтрам.' : 'Для попадания в подборку нужно три оценки от разных зрителей.')}
          refresh={community.refresh}>
          {communityMovies.length > 0 && <MovieGrid movies={communityMovies} ratings={new Map(community.titles.map(item => [item.movie.id, item.rating]))}
            favorites={favoriteIds} favorite={toggleFavorite} detail={showDetails}/>}
        </RecommendationShelf>}

        {section==='favorites' && !query.trim() && !!state.favorites.length && <Lists lists={state.lists||[]} selected={selectedList} select={setSelectedList} movies={state.favorites}/>}
        {hasTools && !plan && ((!sectionLinks && !inLibrary) || filtersOpen) && <div className="filterbar">
          {(query.trim() || newReleases || section === 'favorites' || section === 'history') && <FormatTabs value={filter} instant={navigationInstant} change={(value, instant) => { setNavigationInstant(instant); setFilter(value); setGenre('Все жанры') }}/>}
          {(newReleases || section === 'films' || section === 'series' || searchingCatalog) && <Select
            label={t("Год выпуска")} className="genre-select year-select" value={year}
            options={[{ value: 'all', label: newReleases ? t('{0} год', catalogYear) : t('Все годы') }, ...releaseYears.filter(value => !newReleases || value !== String(catalogYear)).map(value => ({ value, label: t('{0} год', value) }))]}
            onChange={value => { setYear(value); setGenre('Все жанры') }} typeahead
          />}
          <CountryFilter regions={regions} excluded={excludedCountries}
            changeRegions={values => { setRegions(values); setGenre('Все жанры') }}
            changeExcluded={countries => { setExcludedCountries(countries); setGenre('Все жанры') }}/>
          <Select label={t("Жанр")} className="genre-select" value={genre} onChange={setGenre}
            options={[{ value: 'Все жанры', label: 'Все жанры' }, ...genres.map(g => ({ value: g, label: genreLabel(g) }))]}/>
          {(filter !== 'all' || genre !== 'Все жанры' || sort !== 'popular' || year !== 'all' || regions.length > 0 || excludedCountries.length > 0) &&
            <GlassButton className="quiet-button" onClick={() => { setFilter('all'); setGenre('Все жанры'); setSort('popular'); setYear('all'); setRegions([]); setExcludedCountries([]) }}>{t("Сбросить фильтры")}</GlassButton>}
          {!sectionLinks && !inLibrary && filterActions}
        </div>}
        {homeBrowse && visible.length > 0 && <div className="catalog-heading"><h2>{genre !== ALL_GENRES ? genreLabel(genre) : filter !== 'all' ? t(filter === 'films' ? 'Фильмы' : 'Сериалы') : t('В тренде')}</h2></div>}
        {inLibrary&&section==='history' ? (visible.length>0&&<RecentList movies={visible} open={showDetails} play={requestWatch} busy={watching} searching={!!localTerm} clear={()=>perform(()=>api!.clearHistory())}/>) :
        <MovieGrid eager={showHero && !startupDone} layout={section !== 'home' && isCatalog ? catalogLayout : 'grid'} showType={filter === 'all' && (Boolean(query.trim()) || !['films', 'series'].includes(section))} movies={visible} favorites={favoriteIds} favorite={toggleFavorite} detail={query.trim() ? movie => { associations.select(movie); showDetails(movie) } : showDetails} />}
        {!visible.length && !catalogLoading && !nextCatalogPage && !catalogError && <div className="empty-state">
          {section === 'favorites' ? <Bookmark size={32}/> : section === 'history' ? <Clock3 size={32}/> : <Search size={32}/>}
          {localTerm ? <>
            <h3>{enUI?'No matches':'Ничего не найдено'}</h3>
            <GlassButton className="quiet-button" onClick={()=>setLibraryTerm('')}>{enUI?'Clear search':'Сбросить поиск'}</GlassButton>
          </> : filtersActive ? <>
            <h3>{enUI ? 'No matches with these filters' : 'По этим фильтрам ничего нет'}</h3>
            {!!excludedCountries.length && <p>{enUI ? 'Your country exclusions will stay in place.' : 'Исключённые страны останутся скрыты.'}</p>}
            <GlassButton className="primary-button button-sm" onClick={resetFilters}>{enUI ? 'Reset filters' : 'Сбросить фильтры'}</GlassButton>
          </> : query.trim() ? <>
            <h3>{t('Ничего не найдено')}</h3>
            <p>{enUI ? 'Try a character, a scene or a different title.' : 'Попробуйте описать сцену или вспомнить имя персонажа.'}</p>
            <GlassButton className="primary-button button-sm" onClick={() => { setVoiceOnOpen(false); setSearchDraft(query); setSearchOpen(true) }}>{enUI ? 'Edit search' : 'Изменить запрос'}</GlassButton>
          </> : section === 'favorites' && selectedList ? <>
            <h3>{enUI ? 'This list is empty' : 'В списке пока пусто'}</h3>
            <p>{enUI ? 'Choose Edit to add movies.' : 'Нажмите «Изменить», чтобы добавить фильмы.'}</p>
            <GlassButton className="primary-button button-sm" onClick={() => setSelectedList('')}>{enUI ? 'All saved titles' : 'Вся коллекция'}</GlassButton>
          </> : <>
            <h3>{section === 'favorites' ? t('В коллекции пока пусто') : section === 'history' ? t('История пустая') : t('В этой подборке ничего нет')}</h3>
            <p>{section === 'favorites' ? t('Нажмите на закладку у любого фильма.') : t('Выберите фильм в каталоге и откройте плеер.')}</p>
            <GlassButton className="primary-button button-sm" onClick={() => go(section === 'trending' ? 'home' : 'trending')}>
              {section === 'trending' ? t('Главная') : t('В тренде')}<ArrowRight size={16}/>
            </GlassButton>
          </>}
        </div>}
        {isCatalog && catalogError && <div className="catalog-error" role="alert">{catalogError}<button onClick={() => loadMore(true)}>{t("Повторить")}</button></div>}
        {catalogLoading && (searchingCatalog ? <SearchProgress phase={searchPhase} /> : <div className="catalog-autoload" role="status"><RotateCw className="spin" size={16}/>{t("Загружаем каталог…")}</div>)}
      </>}
        
      </CatalogScene>}
    </div>

    </div>
    {pendingMovie && !detail && <div className="watch-progress" role="status">
      <div className="watch-art"><MoviePoster movie={pendingMovie} decorative thumbnail lazy={false}/></div>
      <div className="watch-copy">{pendingMovie.title}<span>{getLanguage()==='en' ? 'Finding a player…' : 'Ищем плеер…'}</span></div>
      <i className="watch-spinner" aria-hidden="true"/>
    </div>}
    {showHero && !remote && !overlay && !preview && !notification && !selectOpen && !state.immersive &&
      availableUpdate?.phase !== 'external' && state.community?.configured &&
      (state.community.consent !== true && state.community.github?.signedIn !== false) &&
      <RatingsPrompt open={openCommunity}/>}
    {startupDone && notification && <FeedbackToast key={notification.id} notice={notification.feedback} message={notification.message} action={notification.action}
      close={() => setNotification(current => current?.id === notification.id ? null : current)}
      undo={notification.feedback?.undoToken ? () => api!.undoFeedback(notification.feedback!.undoToken!) : undefined}/>}
    {startupDone && !notification && !state.immersive && availableUpdate?.phase === 'external' && updateKey && updateKey !== dismissedUpdate &&
      <FeedbackToast key={updateKey} title={updateTitle ?? undefined} duration={10000}
        action={{ label: t('Открыть релиз'), run: () => api!.applyUpdate() }}
        close={() => setDismissedUpdate(updateKey)}/>}
    {suggesting && <Suggestion close={()=>setSuggesting(false)}/>}
    {infoMovie && <PlaybackInfo key={infoMovie.id} initial={infoMovie} close={()=>setInfoTab(null)}
      community={!!state.community?.configured} score={state.scores[infoMovie.id]?.value}/>}
    {supportOpen && <SupportDialog close={() => { setSupportOpen(false); document.querySelector<HTMLButtonElement>('.header-profile')?.focus({ preventScroll: true }) }} />}
    {startupDone && searchOpen && <SearchDialog anchor={searchAnchor} voiceOnOpen={voiceOnOpen} query={searchDraft} change={setSearchDraft} movies={searchSuggestions} history={state.history} busy={indexing} phase={searchPhase} error={indexError} close={closeSearch} choose={chooseSearch} submit={search} allResults={format=>beginSearch(searchDraft,format)} />}
  </div>
}

function BrowserToolbar({ tab, onNavigate, onWatch, watching }: { tab: RemoteTab; onNavigate: (a: string, address?: string) => void; onWatch: () => void; watching: boolean }) {
  const [address, setAddress] = useState(tab.url)
  useEffect(() => { setAddress(tab.url) }, [tab.url])
  return <div className="remote-toolbar">
    <div className="browser-nav">
      <button className="icon-button" aria-label={t("Назад")} disabled={!tab.canBack} onClick={() => onNavigate('back')}><ArrowLeft size={16} /></button>
      <button className="icon-button" aria-label={t("Вперёд")} disabled={!tab.canForward} onClick={() => onNavigate('forward')}><ArrowRight size={16} /></button>
      <button className="icon-button" aria-label={t("Обновить")} onClick={() => onNavigate('reload')}><RotateCw size={16} className={tab.loading ? 'spin' : ''} /></button>
    </div>
    <form className="browser-address-form" onSubmit={e => { e.preventDefault(); onNavigate('address', /^https?:\/\//i.test(address.trim()) ? address.trim() : 'https://' + address.trim()) }}>
      <input className="browser-address" aria-label={t("Адрес сайта")} value={address} onChange={e => setAddress(e.target.value)} />
    </form>
    {tab.detected && <GlassButton variant="filled" className="primary-button compact-button" disabled={watching} onClick={onWatch}><Play size={14} fill="currentColor" />{t("Смотреть")}</GlassButton>}
    <button className="icon-button" aria-label={t("Открыть в браузере")} onClick={() => onNavigate('external')}><ExternalLink size={16} /></button>
    <button className="icon-button" aria-label={t("Полный экран (F11)")} onClick={() => api?.window('fullscreen')}><Maximize2 size={16} /></button>
  </div>
}

function PlaybackToolbar({ tab, onInfo, onDetails, onRelated, onProvider, onNavigate, onClose }: {
  tab: RemoteTab; onInfo: () => void; onDetails: () => void; onRelated: () => void; onProvider: (provider: number) => void;
  onNavigate: (action: 'external' | 'reload') => void; onClose?: () => void;
}) {
  const trailer = tab.kind === 'trailer'
  const episode = tab.playback?.episode
  const providers = tab.providers.map((provider, i) => ({ value: String(i), label: provider.name }))
  const endTime=!trailer && tab.playback && !tab.playback.paused && finishAt(tab.playback.duration,tab.playback.time,Date.now(),tab.playback.rate)
  const metadata = trailer ? t('Трейлер') : episode ? t('Сезон {0} · Серия {1}', episode.season, episode.episode) : null
  return <div className="remote-toolbar playback-toolbar">
    <div className="playback-heading">
      <GlassButton type="button" className="icon-button playback-back" aria-label={trailer?t('К описанию фильма'):'Свернуть в «Продолжить просмотр»'} title={trailer?t('К описанию фильма'):'Свернуть в «Продолжить просмотр»'} onClick={onDetails}><ArrowLeft size={20}/></GlassButton>
      {tab.movie && <button type="button" className="playback-art" aria-haspopup="dialog"
        aria-label={t('Подробнее о «{0}»',tab.movie.title)} title={t('Подробнее о «{0}»',tab.movie.title)} onClick={onInfo}>
        <MoviePoster movie={tab.movie} decorative lazy={false}/>
      </button>}
      <div className="playback-heading-copy">
        <div className="playback-title"><h1>{tab.movie?.title || tab.title}</h1>{!!tab.movie?.year && <small>{tab.movie.year}</small>}</div>
        {(metadata||endTime) && <p>{[metadata,endTime && (getLanguage()==='en'?'Ends at ':'До ')+endTime].filter(Boolean).join(' · ')}</p>}
      </div>
    </div>
    {!trailer && providers.length > 0 && <div className="playback-choices">
      <Select label={t('Источник')} playbackIcon="source" className="provider-select" value={String(tab.provider)}
        onChange={value => { if (Number(value) !== tab.provider) onProvider(Number(value)) }} options={providers} />
    </div>}
    <div className="playback-tools">
      {tab.introAction && <button className="quiet-button playback-intro" type="button" onClick={()=>tab.introAction && api?.intro(tab.id,tab.introAction)}>
        {t(({start:'Начало заставки',end:'Конец заставки',skip:'Пропустить заставку'})[tab.introAction])}
      </button>}
      <PlayerMenu player={trailer ? undefined : tab} related={!trailer ? onRelated : undefined} reload={() => onNavigate('reload')}/>
      <GlassButton type="button" className="icon-button playback-external" aria-label={t('Открыть в браузере')} onClick={() => onNavigate('external')}><ExternalLink size={17}/></GlassButton>
      <GlassButton type="button" className="icon-button playback-fullscreen" aria-label={t('Полный экран (F11)')} onClick={() => api?.window('fullscreen')}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 5H5v4"/><path d="M15 5h4v4"/><path d="M9 19H5v-4"/><path d="M15 19h4v-4"/>
        </svg>
      </GlassButton>
      {onClose && <GlassButton type="button" className="icon-button playback-close" aria-label={t('Закрыть {0}', tab.title)} onClick={onClose}><X size={18}/></GlassButton>}
    </div>
  </div>
}

function mixFeeds(films: Movie[], series: Movie[]) {
  const merged = new Map<number, Movie>()
  for (let index = 0; index < Math.max(films.length, series.length); index++) {
    for (const movie of [films[index], series[index]]) if (movie && !merged.has(movie.id)) merged.set(movie.id, movie)
  }
  return [...merged.values()]
}

function formatSeasons(count: number) {
  if (getLanguage() === 'en') return count + (count === 1 ? ' season' : ' seasons')
  const n = count % 100
  return `${count} ${n >= 11 && n <= 14 ? 'сезонов' : count % 10 === 1 ? 'сезон' : count % 10 >= 2 && count % 10 <= 4 ? 'сезона' : 'сезонов'}`
}

const MovieGrid = memo(function MovieGrid({ movies, favorites, favorite, detail, showType = true, layout = 'grid', eager = false, ratings, feedback }: {
  feedback?: FeedbackControls
  showType?: boolean; movies: Movie[]; favorites: Set<number>; layout?: CatalogLayout; eager?: boolean
  ratings?: Map<number, CommunityRating>
  favorite: (movie: Movie) => void; detail: (movie: Movie) => void
}) {
  const icons=useGenreIcons()
  return <div className="movie-grid" data-layout={layout}>{movies.map((movie, index) => <MovieCard icons={icons} key={movie.id} movie={movie} feedback={feedback}
    saved={favorites.has(movie.id)} showType={showType} list={layout === 'list'} eager={eager && index < 12}
    favorite={favorite} detail={detail} community={ratings?.get(movie.id)}/>)}</div>
})

const MovieCard = memo(function MovieCard({ icons,movie, saved, showType, favorite, detail, list, eager, community, feedback }: {
  feedback?: FeedbackControls
  icons:boolean; movie: Movie; saved: boolean; showType: boolean; list: boolean; eager: boolean
  community?: CommunityRating
  favorite: (movie: Movie) => void; detail: (movie: Movie) => void
}) {
  useLanguage()


  const {element, near} = usePosterRange(eager)
  const save = <button className={`poster-save ${saved ? 'is-saved' : ''}`}
    aria-label={saved ? t("Убрать «{0}» из коллекции", movie.title) : t("Сохранить «{0}»", movie.title)}
    onClick={() => favorite(movie)}>
    <Bookmark size={16} fill={saved ? 'currentColor' : undefined}/>
  </button>
  return <article className="movie-card" data-movie-id={movie.id}
    onClick={list ? event => { if (!(event.target as Element).closest('button')) detail(movie) } : undefined}
    onContextMenu={event => { event.preventDefault(); showFilmMenu(movie,event.currentTarget,event.clientX,event.clientY) }}
    onKeyDown={event => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault()
        showFilmMenu(movie,event.currentTarget)
      }
    }}>
    <div ref={element} className="poster-wrap">
      <button className="poster-button" aria-label={t("Подробнее о «{0}»", movie.title)} onClick={() => detail(movie)}>
        {near && <MoviePoster key={movie.poster} movie={movie} className="poster" lazy={false} thumbnail decorative/>}
        {near && !list && showType && movie.type === 'series' && <span className="series-label" aria-hidden="true">{t("Сериал")}</span>}
        {near && !list && <PosterHover/>}
      </button>
      {!list && <>{save}{near && <CardFacts rating={movie.rating} community={community} genres={movie.genres} icons={icons}/>}</>}
      {feedback && <RecommendationFeedback controls={feedback} movie={movie}/>}
    </div>
    <div className="movie-card-copy">
      <button className="movie-title title-4" onClick={() => detail(movie)}>{movie.title}</button>
      <p className="movie-meta caption-5">{movie.episodeMatch || [movie.year, list && showType && movie.type === 'series' && t("Сериал"), movie.type === 'series' && movie.seasons ? formatSeasons(movie.seasons) : undefined, !icons && movie.genres.map(genreLabel).join(' · ')].filter(Boolean).join(' · ')}</p>
    </div>

    {list && <div className="movie-list-actions">{near && <CardFacts inline rating={movie.rating} community={community} genres={movie.genres} icons={icons}/>}{save}</div>}
  </article>
})

function OpenTabs({tabs, active, select, close}: {
  tabs: RemoteTab[]; active: string; select: (id:string)=>void; close:(id:string)=>void
}) {
  const wheel = useRef({time:0,delta:0})
  const track = useRef<HTMLDivElement>(null)
  const [edges,setEdges] = useState({left:false,right:false})
  const measure = useCallback(() => {
    const el = track.current!
    const left = el.scrollLeft > 1, right = el.scrollWidth - el.clientWidth - el.scrollLeft > 1
    setEdges(old => old.left === left && old.right === right ? old : {left,right})
  }, [])
  useLayoutEffect(() => {
    const el = track.current!
    const resize = new ResizeObserver(() => {
      el.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'})
      measure()
    })
    resize.observe(el)
    return () => resize.disconnect()
  }, [active,tabs.length,measure])
  function page(direction:number) {
    const el = track.current!
    el.scrollBy({left:direction * el.clientWidth * .8, behavior:
      document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  }
  const overflow = edges.left || edges.right
  const label = document.documentElement.lang.startsWith('en') ? 'Open tabs' : 'Открытые вкладки'
  return <div className="tabbar open-tabs" role="navigation" aria-label={label}>
    {overflow && <button disabled={!edges.left} aria-label={t('Назад')} onClick={()=>page(-1)}><ArrowLeft size={16}/></button>}
    <div className="open-track" ref={track} onScroll={measure} onWheel={event=>{
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      const last = wheel.current
      if (event.timeStamp - last.time > 180 || last.delta * event.deltaY < 0) last.delta = 0
      last.time = event.timeStamp
      last.delta += event.deltaY * (event.deltaMode === 1 ? 18 : 1)
      if (Math.abs(last.delta) >= 45) {
        const width = event.currentTarget.firstElementChild?.clientWidth ?? 0
        event.currentTarget.scrollBy({left:Math.sign(last.delta) * (width + 6)})
        last.delta = 0
      }
    }} onKeyDown={event=>{
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.open-title'))
      const i = buttons.findIndex(b => b.parentElement?.contains(event.target as Node))
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 :
        (i + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
      buttons[next].focus()
    }}>
      {tabs.map(tab => <div className={tab.id === active ? 'active' : ''} key={tab.id}>
        <button className="open-title" title={tab.title} aria-current={tab.id === active ? 'page' : undefined} onClick={()=>select(tab.id)}>
          {tab.kind === 'site' ? <Globe2 size={14}/> : <Play size={14}/>}<span>{tab.title}</span>
        </button>
        <button className="open-close" aria-label={t('Закрыть {0}',tab.title)} onClick={()=>close(tab.id)}><X size={14}/></button>
      </div>)}
    </div>
    {overflow && <button disabled={!edges.right} aria-label={t('Вперёд')} onClick={()=>page(1)}><ArrowRight size={16}/></button>}
    {tabs.length > 1 && <Select label={label} value="" className="open-count" onChange={select}
      options={[{value:'',label:String(tabs.length)}, ...tabs.map(tab=>({value:tab.id,label:tab.title}))]}/>}
  </div>
}
