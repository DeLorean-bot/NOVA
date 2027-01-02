import type { Language, LanguageMode } from './i18n'

export type UpdateStatus =
  | { phase: 'idle' | 'checking' | 'current' | 'error' }
  | { phase: 'external' | 'ready' | 'installing'; version: string }
  | { phase: 'downloading'; version: string; progress: number | null }

export type Movie = {
  id: number; type: 'film' | 'series'; title: string; original: string; year: number | null;
  vibixId?: number;
  poster: string; posterAlternates?: string[]; cover: string; rating: number | null; age: string; genres: string[]; description: string;
  openedAt?: string; resumeSource?: string; episodeMatch?: string; noticeText?: string;
  premiereDate?: string; premiereSource?: string;
  available?: boolean | null;
  seasons?: number;
  watchedSeconds?: number; lastWatchedAt?: string;
  resumePosition?: number; resumeVoice?: string;
  resumeQuality?: string;
  resumeEpisode?: { season: number; episode: number };
  episodeWatch?: Record<string, number>; watchedRanges?: [number, number][]; watchedDuration?: number; completed?: boolean;
  imdbId?: string; imdbRating?: number | null; directors?: string; actors?: string;
  country?: string; runtime?: number | null; trailer?: string;
  contentWarnings?: string[];
}
export type TomatoRating = { url: string; rating: null | { score: number; sentiment: string; source: string; checkedAt: string } }
export type Release = Movie & { addedAt: string; available: boolean | null; checkedAt?: string; availableAt?: string; unread: boolean; noticeDismissed?: boolean; error?: string }
export type Playback = { rate?:number; width: number; height: number; time: number; duration: number | null; paused: boolean; ready: number; error: number | null; frames: number; dropped: number; episode?: NonNullable<Movie['resumeEpisode']> }
export type Provider = { name: string; translations: { name: string; quality: string }[] }
export type RemoteTab = {
  sleepUntil?: number;
  id: string; title: string; url: string; loading: boolean; canBack: boolean; canForward: boolean;
  error: string; detected: { type: 'film' | 'series'; id: number } | null; kind: 'site' | 'player' | 'trailer';
  movie: Movie | null; providers: Provider[]; provider: number; translation: number;
  adblock: { enabled: boolean; blocked: number };
  introAction?: 'start'|'end'|'skip'|null; playback: Playback | null;
}
export type LocalProfile = { name: string; avatar: string }
export type MenuIconName = 'Star'|'ThumbDown'|'EyeOff'|'ThumbUp'|'Play'|'Volume2'|'User'|'Palette'|'Settings'|'Info'|'RotateCw'|'ShieldCheck'|'Bell'|'Film'|'Tv'|'Clock3'|'X'
export type NativeMenuItem = { value:string;label:string;provider?:boolean;icon?:MenuIconName;checked?:boolean;disabled?:boolean;secondary?:string;time?:string;unread?:boolean;auxiliary?:{value:string;label:string} }
export type NativeMenuModel = { closeLabel?:string; id:string;label:string;role:'menu'|'listbox';rect:{x:number;y:number;width:number;height:number};items:NativeMenuItem[];focus:'first'|'last'|null;title?:string;empty?:string;variant?:'notices'|'playback';headerAction?:{value:string;label:string;disabled?:boolean} }
export type SavedPlaybackChoice = { id: number; voice?: string; quality?: string; voiceLabel?: string; qualityLabel?: string }
export type MovieList = {name:string; ids:number[]}
export type AppState = {
  lastPlayer?: number | null; lists?: MovieList[]; activity?: Release[];
  playbackChoices?: SavedPlaybackChoice[];
  profile: LocalProfile;
  favorites: Movie[]; history: Movie[]; releases: Release[]; sites: { id: string; name: string; url: string }[];
  tabs: RemoteTab[]; active: string | null; source: string;
  autoNext?:boolean; theme: 'light' | 'dark'; motion: boolean; glassBackground: boolean; sidebarCollapsed: boolean; immersive: boolean; fullscreen: boolean; customCaption?: boolean; maximized?: boolean;
  taste: Taste;
  scores: Record<number, TitleScore>;
  community?: CommunityPreferences;
}
export type CommunityPreferences = {
  configured: boolean; consent: boolean | null; invited: boolean; pending: boolean;
  github?: { signedIn: boolean; login: { waiting?: boolean; code?: string; failed?: boolean } | null };
}
export type CommunityRating = { id: number; average: number; count: number }
export type CommunityTitle = { movie: Movie; rating: CommunityRating }
export type PlayerBounds = { x: number; y: number; width: number; height: number }
export type TitleScore = { movie: Movie; value: number }
export type Taste = { liked: Movie[]; disliked: Movie[]; hidden: Movie[]; genres: string[]; blockedGenres: string[]; seen: number[] }
export type FilmOpinion = 'like' | 'dislike' | 'hide' | 'reset'
export type FeedbackNotice = { id:string;movie:Movie;message:string;undoToken?:string }
export type Catalog = { movies: Movie[]; total: number; hasMore: boolean }
export type SearchPhase = 'catalog' | 'description' | 'reviews' | 'matching'
export type CastCredit = { name: string; titles: { id: number; title: string }[] }
export type API = {
  sceneColors?(id:string, provider:number, translation:number, previousTime:number):Promise<{time:number; pixels?:number[]}|null>;
  onTab?(listener:(tab:RemoteTab)=>void):()=>void;
  onMenuAction?(listener:(id:string,value:string)=>void):()=>void;
  openMenu?(model:NativeMenuModel):Promise<{value?:string;keyboard:boolean}>;updateMenu?(model:NativeMenuModel):Promise<void>;closeMenu?(id:string):Promise<void>;focusMenu?(id:string,edge:'first'|'last'):Promise<void>;
  initialTheme: 'light' | 'dark';
  initialLanguage?: Language;
  initialLanguageMode?: LanguageMode;
  onConfirmation(listener: (code: string) => void): () => void;
  initialMotion: boolean;
  initialGlassBackground: boolean;
  initialSidebarCollapsed: boolean;
  shortFilms(minutes:number): Promise<Movie[]>;
  state(): Promise<AppState>; catalog(type: 'films' | 'series', page: number): Promise<Catalog>;
  lanSyncStatus(): Promise<{ enabled: boolean; lastSync: number; addresses: string[]; host: string }>;
  lanSyncInvite(host: string): Promise<{ code: string; qr: string }>;
  lanSyncDisconnect(): Promise<void>;
  lanSyncCopy(text: string): Promise<void>;
  updateNotes(version: string): Promise<string | null>;
  updateStatus(): Promise<UpdateStatus>;
  checkUpdate(background?: boolean): Promise<void>;
  applyUpdate(): Promise<void>;
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void;
  onShowUpdates(listener: () => void): () => void;
  prepareVoice(language: string): Promise<void>;
  onVoiceDownload(callback: (bytes: number) => void): () => void;
  recognizeVoice(samples: Float32Array, language: string): Promise<string>;
  search(query: string, page?: number, requestId?: number): Promise<{ movies: Movie[]; nextPage: number | null }>;
  onSearchPhase(listener: (requestId: number, phase: SearchPhase, partial?: {query:string; movies:Movie[]}) => void): () => void;
  episodeEnded(): Promise<boolean>;
  castCredits(id: number): Promise<CastCredit[]>;
  rejectCredits(id:number):Promise<void>;
  markWatched(id:number,done:boolean):Promise<void>;
  finishSeries(id: number): Promise<void>;
  onWatchFinished(listener: (movie: Movie, season?:number, final?:boolean, rated?:boolean, detected?:boolean) => void): () => void;
  browse(type: 'films' | 'series', page?: number, options?: { year?: number; minYear?: number; order?: 'date' | 'year' }): Promise<{ movies: Movie[]; nextPage: number | null }>;
  recommendations(refresh?: boolean): Promise<{ movies: Movie[]; added: number; hasMore: boolean; seen: number[] }>;
  rateMovie(movie: Movie, action: FilmOpinion): Promise<void>;
  undoFeedback(token:string): Promise<void>;
  imdbPosters(query:string):Promise<import("./poster-sources").ImdbSuggestions>;
  posterTitle(title:string):Promise<Movie[]>;
  posterStatus(id:number,size:'small'|'large'):Promise<{missing:boolean}>;
  onFeedback(listener:(notice:FeedbackNotice)=>void):()=>void;
  tasteGenres(genres: string[], blocked: string[]): Promise<void>;
  recommendationsSeen(ids: number[]): Promise<void>;
  upcoming(): Promise<Movie[]>;
  details(movie: Movie): Promise<Movie>; ratings(imdbId: string, type: 'film' | 'series'): Promise<TomatoRating>; trailer(movie: Movie | number): Promise<string>;
  trailerPreview(movie: Movie | null, rect?: PlayerBounds): Promise<string | null>;
  trailerPreviewBounds(id: string, rect: PlayerBounds): Promise<void>;
  scoreTitle(id: number | Movie, score: number | null): Promise<void>;
  communityTop(): Promise<CommunityTitle[]>;
  communityRating(id: number): Promise<CommunityRating | null>;
  setCommunityConsent(value: boolean): Promise<boolean>;
  copyCommunityGithubCode(): Promise<boolean>;
  openCommunityGithub(): Promise<void>;
  cancelCommunityGithub(): Promise<void>;
  reconnectCommunityGithub(): Promise<void>;
  onCommunitySharingEnabled(listener: () => void): () => void;
  dismissCommunityInvitation(): Promise<void>;
  reconnectCommunity(): Promise<void>;
  open(url: string): Promise<string>; home(): Promise<void>; tab(id: string): Promise<void>; closeTab(id: string): Promise<void>;
  bounds(rect: { x: number; y: number; width: number; height: number }): Promise<void>;
  conceal(value: boolean | 'finale'): Promise<string | null>; navigate(action: string, address?: string): Promise<void>; watch(movie: Movie): Promise<string>;
  intro(id:string, action:'start'|'end'|'skip'):Promise<void>;
  provider(index: number, translation: number): Promise<void>; favorite(movie: Movie): Promise<void>;
  addSite(name: string, url: string): Promise<void>; removeSite(id: string): Promise<void>; clearHistory(): Promise<void>;
  followRelease(movie: Movie): Promise<void>; unfollowRelease(id: number): Promise<void>;
  checkReleases(): Promise<AppState>; readReleases(id?: number): Promise<void>; dismissReleaseNotices(ids: number[]): Promise<void>;
  updateProfile(patch: Partial<LocalProfile>): Promise<void>;
  theme(mode: 'light' | 'dark'): Promise<void>;
  language(value: LanguageMode): Promise<Language>;
  autoNext(enabled:boolean):Promise<void>;
  motion(enabled: boolean): Promise<void>;
  glassBackground(enabled: boolean): Promise<void>;
  sidebar(collapsed?: boolean): Promise<void>;
  accountLibrary(id: string | null, consent?: boolean): Promise<boolean>;
  window(action: string): Promise<void>; onState(listener: (state: AppState) => void): () => void;
  onFocusSearch(listener: () => void): () => void;
  dismissPreview(id:number):Promise<void>;
  discordStatus():Promise<{enabled:boolean;status:string}>;
  discordConfig(enabled:boolean):Promise<{enabled:boolean;status:string}>;
  lists(lists:MovieList[]):Promise<void>;
  onShowNotice(listener:(movie:Movie)=>void):()=>void;
  onShowReleases(listener: () => void): () => void;
}
declare global { interface Window { kadr?: API } }
