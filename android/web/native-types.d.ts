declare module '*.cjs' {
  type Source = import('./catalog').Source
  export type PlaybackChoice = { id: number; provider: string; voice: string; quality: string; voiceLabel?: string; qualityLabel?: string }
  export function remember(items: PlaybackChoice[], id: number, provider: Source, track: number): PlaybackChoice[]
  export function preferredTrack(provider: Source, choice?: PlaybackChoice): number
  export function orderSources(items: Source[], choice: PlaybackChoice | undefined, fallback: string, supports: (provider: Source) => boolean): Source[]
  export function observe(records: import('./sync-types').SyncRecords, library: import('./sync-types').SyncLibrary, writer: string, now?: number, active?: boolean): import('./sync-types').SyncRecords
  export function merge(local: import('./sync-types').SyncRecords, remote: import('./sync-types').SyncRecords): import('./sync-types').SyncRecords
  export function apply(records: import('./sync-types').SyncRecords, library: import('./sync-types').SyncLibrary): import('./sync-types').SyncLibrary
  export function episodeCoordinates(value: unknown): import('../../src/types').Movie['resumeEpisode']
  export function collapsEpisodeUrl(url: string, episode: import('../../src/types').Movie['resumeEpisode'], time?: number): string | undefined
  export function normalizeMovie(value: unknown): import('../../src/types').Movie
  export function mergeCatalogMovies(primary: import('../../src/types').Movie[], extra: import('../../src/types').Movie[]): import('../../src/types').Movie[]
  export function vibixSource(id: number, imdbId?: string, vibixId?: number, type?: 'film' | 'series'): { name: string; url: string; translations: [] }
  export function vibixMovie(value: unknown): import('../../src/types').Movie
  export const VIBIX_ID_BASE: number
  export function createVibixSnapshot(request: typeof fetch, bundled: (type: string) => Promise<unknown>): {
    (params: Record<string, string>, blocked: Set<number>): Promise<{ items: unknown[]; nextPage: number | null } | null>
    match(movies: import('../../src/types').Movie[], blocked: Set<number>): Promise<import('../../src/types').Movie[]>
  }
  export function metadataPage(value: unknown, page: number): {
    movies: (import('../../src/types').Movie & { tmdbId?: string })[]; nextPage: number | null
  }
  export function externalTitle(query: string): { imdb?: string; tmdb?: string; type?: 'film' | 'series' } | null
  export function plotWords(query: string): string[]
  export function findPlotMovies(
    query: string,
    json: (url: string) => Promise<unknown>,
    findMovie: (candidate: { id?: number; imdb?: string; tmdb?: string; title?: string; year?: number; type?: 'film' | 'series' }) => Promise<import('../../src/types').Movie | undefined>,
    report?: (phase: import('../../src/types').SearchPhase) => void,
  ): Promise<import('../../src/types').Movie[]>
}
