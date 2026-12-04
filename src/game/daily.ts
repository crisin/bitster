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

export type DailyPhase = "playing" | "genre" | "reveal" | "finished";

/** The four chips of a genre bonus question — exactly one of them is right */
export interface DailyGenreQuestion {
  options: string[];
  correct: string;
}

export interface DailyGenreResult extends DailyGenreQuestion {
  picked: string;
  hit: boolean;
}

export interface DailyRound {
  song: Song;
  /** Gap the player chose */
  position: number;
  correct: boolean;
  /** Bonus question — absent when no genre was known for the song */
  genre?: DailyGenreResult;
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
  /** The pending bonus question — only set while phase is "genre" */
  genreQuestion: DailyGenreQuestion | null;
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
    genreQuestion: null,
  };
}

export function currentDailySong(state: DailyState): Song | null {
  return state.phase === "finished" ? null : (state.songs[state.index] ?? null);
}

/**
 * Place the current song into the chosen gap. Right = the card stays on the
 * timeline, wrong = it is discarded. With a known `genre` the round detours
 * through the bonus question first; without one (fail-open: the provider sent
 * nothing) it moves straight to its reveal.
 */
export function placeDaily(
  state: DailyState,
  position: number,
  genre?: string | null,
): DailyState {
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

  const question = genre ? buildGenreQuestion(genre, state.dateKey, song.id) : null;

  return {
    ...state,
    timeline,
    rounds: [...state.rounds, round],
    phase: question ? "genre" : "reveal",
    lastResult: round,
    genreQuestion: question,
  };
}

/**
 * Answer the pending genre bonus question. The verdict lands on the round that
 * was just placed, then the round moves on to its reveal.
 */
export function answerDailyGenre(state: DailyState, picked: string): DailyState {
  if (state.phase !== "genre" || !state.genreQuestion)
    throw new Error("No genre question pending");
  const question = state.genreQuestion;
  if (!question.options.includes(picked)) throw new Error("Not an option");

  const result: DailyGenreResult = {
    ...question,
    picked,
    hit: picked === question.correct,
  };
  const rounds = [...state.rounds];
  const last = rounds[rounds.length - 1];
  if (!last) throw new Error("No round to attach the genre verdict to");
  const updated: DailyRound = { ...last, genre: result };
  rounds[rounds.length - 1] = updated;

  return {
    ...state,
    rounds,
    phase: "reveal",
    lastResult: updated,
    genreQuestion: null,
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

/**
 * Placements are worth one point each; a genre hit is a bonus point on top.
 * `total` counts what was actually askable — songs without a known genre
 * (fail-open) simply never enter the denominator.
 */
export function dailyScore(state: DailyState): { score: number; total: number } {
  const placements = state.rounds.filter((r) => r.correct).length;
  const genreHits = state.rounds.filter((r) => r.genre?.hit).length;
  const genreAsked = state.rounds.filter((r) => r.genre).length;
  return {
    score: placements + genreHits,
    total: state.songs.length + genreAsked,
  };
}

/** Wordle-style result row: one square per round, a 🎸 for each genre hit */
export function dailyGrid(state: DailyState): string {
  return state.rounds
    .map((r) => (r.correct ? "🟩" : "🟥") + (r.genre?.hit ? "🎸" : ""))
    .join("");
}

// -- Genre bonus question -----------------------------------------------------

/**
 * Curated distractor pool — everynoise/Spotify-style lowercase genre names,
 * broad enough that three random picks feel plausible next to any real answer.
 */
export const GENRE_POOL: readonly string[] = [
  "rock",
  "classic rock",
  "hard rock",
  "punk",
  "metal",
  "grunge",
  "britpop",
  "indie rock",
  "garage rock",
  "new wave",
  "synthpop",
  "electropop",
  "dance pop",
  "pop",
  "k-pop",
  "latin pop",
  "disco",
  "funk",
  "soul",
  "r&b",
  "hip hop",
  "trap",
  "reggae",
  "reggaeton",
  "house",
  "techno",
  "electronic",
  "jazz",
  "blues",
  "country",
  "folk",
  "folk rock",
  "singer-songwriter",
  "schlager",
];

/**
 * Four chips, one right. Deterministic per (day, song): the RNG is seeded from
 * both, so every player — and every practice run — sees the same options for
 * the same song on the same day, regardless of play order.
 */
export function buildGenreQuestion(
  genre: string,
  dateKey: string,
  songId: string,
): DailyGenreQuestion {
  const correct = genre.trim().toLowerCase();
  if (!correct) throw new Error("Empty genre");
  const rand = mulberry32(daySeed(dateKey) ^ daySeed(songId));
  const distractors = seededShuffle(
    GENRE_POOL.filter((g) => g !== correct),
    rand,
  ).slice(0, 3);
  return {
    options: seededShuffle([correct, ...distractors], rand),
    correct,
  };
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

/**
 * Fixed genres for the demo pool, so the bonus round is playable without any
 * streaming account. Keyed by song id; unknown ids get no question (fail-open,
 * same contract as a provider without genres).
 */
export function demoGenreFor(songId: string): string | null {
  return DEMO_GENRES[songId] ?? null;
}

const DEMO_GENRES: Record<string, string> = {
  d1: "classic rock",
  d2: "pop",
  d3: "grunge",
  d4: "hip hop",
  d5: "soul",
  d6: "pop",
  d7: "synthpop",
  d8: "classic rock",
  d9: "hard rock",
  d10: "britpop",
  d11: "hip hop",
  d12: "funk",
  d13: "folk rock",
  d14: "funk",
  d15: "new wave",
  d16: "r&b",
  d17: "garage rock",
  d18: "electronic",
  d19: "electropop",
  d20: "pop",
};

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
