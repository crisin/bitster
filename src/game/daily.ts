import { checkPlacement } from "./logic";
import type { Song } from "./types";

/**
 * Daily Dive — the solo mode. One run per day: a handful of songs from the
 * player's own library (or the demo pool), placed one after another into a
 * single timeline. No tokens, no buzzing, no turns — just you against the
 * years. Pure module: no I/O, no stores, same contract as game/logic.ts.
 */

export const DAILY_SONG_COUNT = 10;

/** Local calendar day, e.g. "2026-12-04" — the dive resets at midnight */
export function dailyKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** FNV-1a — turns the date key into a stable 32-bit seed */
export function daySeed(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Mulberry32 — tiny deterministic PRNG, plenty for shuffling a song list */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates with an injected RNG, so a given day always deals the same hand */
export function seededShuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export type DailyPhase = "playing" | "reveal" | "finished";

export interface DailyRound {
  song: Song;
  /** Gap the player chose */
  position: number;
  correct: boolean;
}

export interface DailyState {
  dateKey: string;
  /** The day's hand, in play order */
  songs: Song[];
  /** Index of the song currently being placed */
  index: number;
  /** Correctly placed cards, in chronological order */
  timeline: Song[];
  rounds: DailyRound[];
  phase: DailyPhase;
  /** Verdict of the round being revealed — null outside the reveal */
  lastResult: DailyRound | null;
}

export function createDaily(songs: Song[], dateKey: string): DailyState {
  if (songs.length === 0) throw new Error("A dive needs songs");
  return {
    dateKey,
    songs,
    index: 0,
    timeline: [],
    rounds: [],
    phase: "playing",
    lastResult: null,
  };
}

export function currentDailySong(state: DailyState): Song | null {
  return state.phase === "finished" ? null : (state.songs[state.index] ?? null);
}

/**
 * Place the current song into the chosen gap. Right = the card stays on the
 * timeline, wrong = it is discarded. Either way the round moves to its reveal.
 */
export function placeDaily(state: DailyState, position: number): DailyState {
  if (state.phase !== "playing") throw new Error("Not placing right now");
  const song = state.songs[state.index];
  if (!song) throw new Error("No current song");
  if (position < 0 || position > state.timeline.length)
    throw new Error("Invalid position");

  const correct = checkPlacement(state.timeline, song, position);
  const round: DailyRound = { song, position, correct };
  const timeline = correct
    ? [
        ...state.timeline.slice(0, position),
        song,
        ...state.timeline.slice(position),
      ]
    : state.timeline;

  return {
    ...state,
    timeline,
    rounds: [...state.rounds, round],
    phase: "reveal",
    lastResult: round,
  };
}

/** Leave the reveal: next song, or the end of the dive */
export function nextDaily(state: DailyState): DailyState {
  if (state.phase !== "reveal") throw new Error("Nothing to advance");
  const nextIndex = state.index + 1;
  const finished = nextIndex >= state.songs.length;
  return {
    ...state,
    index: nextIndex,
    phase: finished ? "finished" : "playing",
    lastResult: finished ? state.lastResult : null,
  };
}

export function dailyScore(state: DailyState): { score: number; total: number } {
  return {
    score: state.rounds.filter((r) => r.correct).length,
    total: state.songs.length,
  };
}

/** Wordle-style result row: one square per round */
export function dailyGrid(state: DailyState): string {
  return state.rounds.map((r) => (r.correct ? "🟩" : "🟥")).join("");
}

/** What a finished dive leaves behind for the "already played today" screen */
export interface StoredDaily {
  dateKey: string;
  score: number;
  total: number;
  grid: string;
  demo: boolean;
}

/**
 * Demo fallback when no streaming account is connected: a fixed pool, dealt
 * deterministically by the day — everyone on the demo gets the same dive.
 */
export function demoDailySongs(dateKey: string): Song[] {
  const rand = mulberry32(daySeed(dateKey));
  return seededShuffle(DEMO_POOL, rand).slice(0, DAILY_SONG_COUNT);
}

const DEMO_POOL: Song[] = [
  { id: "d1", uri: "mock:d1", name: "Bohemian Rhapsody", artist: "Queen", year: 1975 },
  { id: "d2", uri: "mock:d2", name: "Billie Jean", artist: "Michael Jackson", year: 1982 },
  { id: "d3", uri: "mock:d3", name: "Smells Like Teen Spirit", artist: "Nirvana", year: 1991 },
  { id: "d4", uri: "mock:d4", name: "Lose Yourself", artist: "Eminem", year: 2002 },
  { id: "d5", uri: "mock:d5", name: "Rolling in the Deep", artist: "Adele", year: 2010 },
  { id: "d6", uri: "mock:d6", name: "Shape of You", artist: "Ed Sheeran", year: 2017 },
  { id: "d7", uri: "mock:d7", name: "Blinding Lights", artist: "The Weeknd", year: 2019 },
  { id: "d8", uri: "mock:d8", name: "Hotel California", artist: "Eagles", year: 1977 },
  { id: "d9", uri: "mock:d9", name: "Sweet Child O' Mine", artist: "Guns N' Roses", year: 1987 },
  { id: "d10", uri: "mock:d10", name: "Wonderwall", artist: "Oasis", year: 1995 },
  { id: "d11", uri: "mock:d11", name: "Hey Ya!", artist: "OutKast", year: 2003 },
  { id: "d12", uri: "mock:d12", name: "Uptown Funk", artist: "Bruno Mars", year: 2014 },
  { id: "d13", uri: "mock:d13", name: "Like a Rolling Stone", artist: "Bob Dylan", year: 1965 },
  { id: "d14", uri: "mock:d14", name: "Superstition", artist: "Stevie Wonder", year: 1972 },
  { id: "d15", uri: "mock:d15", name: "Take On Me", artist: "a-ha", year: 1985 },
  { id: "d16", uri: "mock:d16", name: "No Scrubs", artist: "TLC", year: 1999 },
  { id: "d17", uri: "mock:d17", name: "Seven Nation Army", artist: "The White Stripes", year: 2003 },
  { id: "d18", uri: "mock:d18", name: "Get Lucky", artist: "Daft Punk", year: 2013 },
  { id: "d19", uri: "mock:d19", name: "bad guy", artist: "Billie Eilish", year: 2019 },
  { id: "d20", uri: "mock:d20", name: "As It Was", artist: "Harry Styles", year: 2022 },
];
