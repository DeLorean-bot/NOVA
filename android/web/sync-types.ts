import type { Movie, Taste, TitleScore } from '../../src/types'

export type SyncLibrary = { favorites: Movie[]; history: Movie[]; scores: Record<number, TitleScore>; taste: Taste }
export type SyncRecords = Record<string, { at: number; writer: string; value: unknown }>
