import type { SongShape } from "@/schema/song";

export type Phase =
  | "lobby"
  | "playing"
  | "bitster-window"
  | "reveal"
  | "finished";

/**
 * Provider-agnostic song. The fields — including which of them betray the
 * answer — are declared once in src/schema/song.ts and derived from there.
 */
export interface Song extends SongShape {}

/** Per-game fun stats, tracked by the host and shown on the finished screen */
export interface PlayerStats {
  placedCorrect: number;
  placedWrong: number;
  buzzWins: number;
  buzzFails: number;
  /** Tokens earned via title/artist/year guesses */
  guessTokens: number;
  skips: number;
}

export const EMPTY_STATS: PlayerStats = {
  placedCorrect: 0,
  placedWrong: 0,
  buzzWins: 0,
  buzzFails: 0,
  guessTokens: 0,
  skips: 0,
};

export interface Player {
  id: string;
  name: string;
  score: number;
  timeline: Song[];
  tokens: number;
  /** Songs the player placed incorrectly (removed during reveal) */
  failedSongs: Song[];
  /** Plays on the host's device (pass-and-play) instead of their own connection */
  isLocal: boolean;
  /** Buzz penalties collected ("lose-point" rule) — score = timeline.length - penalties */
  penalties: number;
  stats: PlayerStats;
  /** Socket is alive. False = inside the disconnect grace, still a player. */
  connected: boolean;
  /**
   * Epoch ms at which the disconnect grace expires — null while connected.
   * Absolute (like buzzDeadline) so it survives a host reload unchanged.
   */
  disconnectedUntil: number | null;
}

export interface BuzzRules {
  enabled: boolean;
  penalty: "none" | "lose-point";
  /** Seconds the buzzer has to lock in their placement */
  timerSeconds: number;
}

export interface PlacementRules {
  /** Blitz mode: seconds the active player has to place — null = no limit */
  timerSeconds: number | null;
}

/**
 * What a guess has to get right to be worth a token. This is the difficulty
 * dial: "either" is a party, "both" is what a music nerd expects.
 */
export type GuessRequirement = "either" | "title" | "artist" | "both";

export interface GuessRules {
  require: GuessRequirement;
  /** An exact-enough year is worth one more token */
  yearBonus: boolean;
  /**
   * How far off the year may be and still count. 0 = exact. Anything above 0
   * also quietly absorbs remaster years, which are wrong in the data itself
   * (see P4 in PLAN.md) rather than wrong in the player's head.
   */
  yearTolerance: number;
  /** Song-length bonus: guess the duration within the tolerance = +1★ */
  lengthBonus: boolean;
  /** Seconds the length guess may be off and still count */
  lengthToleranceSec: number;
  /** Album bonus: name the album = +1★ (fuzzy, like the title) */
  albumBonus: boolean;
}

export interface SkipRules {
  /** The reroll: throw this song away and get another one */
  enabled: boolean;
  /** Tokens it costs — 0 makes rerolling free */
  cost: number;
}

export interface TokenRules {
  /** Tokens everyone starts the game with */
  start: number;
}

/**
 * Sabotage: spend ★ to mess with the ACTIVE player's round. Off by default —
 * it changes the social contract of the table, so a mode has to opt in.
 */
export interface AttackRules {
  enabled: boolean;
  /** Tokens one attack costs the attacker */
  cost: number;
  /** ⏱ Pressure: seconds the victim gets (or is cut down to) */
  pressureSeconds: number;
}

export interface GameRules {
  buzz: BuzzRules;
  placement: PlacementRules;
  skip: SkipRules;
  guess: GuessRules;
  tokens: TokenRules;
  attacks: AttackRules;
}

export const BUZZ_TIMER_OPTIONS = [15, 30, 45, 60] as const;
export const DEFAULT_BUZZ_TIMER_SECONDS = 30;

/** Blitz-mode choices — null renders as "Off" */
export const PLACEMENT_TIMER_OPTIONS = [null, 10, 20, 30] as const;

export const WIN_SCORE_OPTIONS = [5, 8, 10, 15, 20] as const;
export const START_TOKEN_OPTIONS = [0, 1, 2, 3, 4] as const;
export const SKIP_COST_OPTIONS = [0, 1, 2] as const;
export const YEAR_TOLERANCE_OPTIONS = [0, 1, 2, 3, 5] as const;
export const LENGTH_TOLERANCE_OPTIONS = [3, 5, 10, 15] as const;
/** Nobody needs a 12-token bankroll; the cap is what the wire enforces */
export const MAX_START_TOKENS = 10;
export const MAX_SKIP_COST = 5;
export const MAX_YEAR_TOLERANCE = 25;
export const MAX_LENGTH_TOLERANCE_SEC = 60;
/** Attack dials for the lobby UI — the MAX_* siblings are the wire bounds */
export const ATTACK_COST_OPTIONS = [1, 2] as const;
export const PRESSURE_SECONDS_OPTIONS = [10, 15, 20, 30] as const;
export const MAX_ATTACK_COST = 5;
export const MAX_PRESSURE_SECONDS = 120;
/** Sanity bound for a length guess on the wire — 2h covers any song */
export const MAX_GUESS_LENGTH_SEC = 7200;

export const DEFAULT_RULES: GameRules = {
  buzz: {
    enabled: true,
    penalty: "none",
    timerSeconds: DEFAULT_BUZZ_TIMER_SECONDS,
  },
  placement: {
    timerSeconds: null,
  },
  skip: {
    enabled: true,
    cost: 1,
  },
  guess: {
    require: "both",
    yearBonus: true,
    yearTolerance: 0,
    lengthBonus: false,
    lengthToleranceSec: 10,
    albumBonus: false,
  },
  tokens: {
    start: 2,
  },
  attacks: {
    enabled: false,
    cost: 1,
    pressureSeconds: 15,
  },
};

export interface GameSettings {
  winScore: number;
  maxPlayers: number;
  rules: GameRules;
  /**
   * Start playback somewhere inside the track instead of at 0:00 — kills the
   * "I know this intro" shortcut. Deliberately OUTSIDE rules: it changes the
   * listening, not the scoring, so it must not flip the mode picker to Custom.
   */
  randomStartPoint: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  winScore: 10,
  maxPlayers: 8,
  rules: DEFAULT_RULES,
  randomStartPoint: false,
};

/**
 * Where this game's songs come from. Decides both the lobby wording and
 * whether the game counts towards the all-time stats — a demo round with mock
 * songs must not, a random-library game must.
 */
export type SongSource = "playlist" | "random" | "pot" | "demo";

/** Bounds for a random pool — it lives in the host's snapshot, so it is capped */
export const MIN_RANDOM_POOL = 10;
export const MAX_RANDOM_POOL = 120;
export const DEFAULT_RANDOM_POOL = 60;

// -- Playlist pot --
// Every player can throw their own playlists into a shared pot; the game then
// draws from the mix. Contributions are resolved on the CONTRIBUTOR's device
// (since Feb 2026 Spotify only serves playlist contents to their owner) and
// travel to the host as plain track lists over a validated P2P action.
//
// FAIRNESS: a contributor has seen their own tracks — title, artist and year —
// so their contribution is an answer sheet. Defused in src/p2p/host.ts:
//   1. The host never picks a song for a player's round that this player
//      contributed (fallback: when ONLY own songs are left, one is picked so
//      the game can go on, but the guess then earns no tokens).
//   2. A player can never bitster-buzz a song they contributed themselves.
// The pot itself (full tracks) lives only in the host's Room and is never
// broadcast — peers only ever see per-player counts and labels (PotSummary).

/** One player's pile in the pot — full tracks, host-side only */
export interface PotContribution {
  playerId: string;
  /** Snapshot — shown in summaries even after the player leaves */
  playerName: string;
  /** Playlist names (or "🎲 Surprise Mix") this pile was filled from */
  labels: string[];
  tracks: Song[];
}

/** What peers get to see about the pot: counts and labels, never tracks */
export interface PotSummary {
  playerId: string;
  playerName: string;
  count: number;
  labels: string[];
}

/** Wire + storage bounds: the pot rides in the host's snapshot */
export const MAX_POT_TRACKS_PER_PLAYER = 200;
/** The mixed game pool is capped too — a pot game must still end someday */
export const MAX_POT_TOTAL = 400;
export const MAX_POT_LABEL_LENGTH = 100;
export const MAX_POT_LABELS_PER_PLAYER = 16;
/** More contributors than any room could hold is not a pot */
export const MAX_POT_CONTRIBUTORS = 32;

export interface Room {
  code: string;
  hostId: string;
  players: Player[];
  playlist: Song[];
  playedSongs: Song[];
  currentPlayerIndex: number;
  currentSong: Song | null;
  phase: Phase;
  settings: GameSettings;
  buzzerId: string | null;
  /** Epoch ms until which the buzzer may lock in — null when no buzz is running */
  buzzDeadline: number | null;
  /** Blitz mode: epoch ms until which the active player must place — null = no limit */
  placeDeadline: number | null;
  /** Players who declared "no bitster" for the current window */
  passedIds: string[];
  playlistName: string | null;
  playlistImageUrl: string | null;
  /** Canonical share link, kept so the end screen can hand it round */
  playlistUrl: string | null;
  // Lazy loading — fetch songs on demand instead of loading entire playlist
  playlistId: string | null;
  playlistTrackCount: number;
  playedIndices: number[];
  songSource: SongSource;
  /**
   * The shared playlist pot — one pile per contributing player, full tracks.
   * Host-side only: buildGameState() reduces it to PotSummary[], because the
   * tracks are the answers. Survives startGame so the host can keep checking
   * who contributed the current song (fairness rules above).
   */
  pot: PotContribution[];
  /**
   * Append-only log of the rounds played so far. Host-side only — it holds the
   * REAL year of every song, including ones that were skipped or timed out and
   * therefore never revealed. It must never enter buildGameState().
   */
  rounds: RoundRecord[];
}

export interface PlacementResult {
  correct: boolean;
  song: Song;
  /** True when the active player ran out of time instead of placing (Blitz) */
  timedOut?: boolean;
  /**
   * Whose timeline the card ended up in — the active player, the buzzer who
   * stole it, or nobody. Set by the host at the reveal, once the buzz is
   * resolved. Absent from older hosts.
   */
  awardedTo?: string | null;
}

// -- Round log --
// Written by the host as each round ends; the basis for the end screen, the
// end-of-game recap and the local history on every device.

export type RoundOutcome = "placed" | "timeout" | "skipped" | "abandoned";

/** What the active player typed, plus the verdict and the reward it earned */
export interface RoundGuess {
  /** As typed, trimmed to MAX_GUESS_TEXT */
  title: string;
  artist: string;
  /** null = no year guessed this round */
  year: number | null;
  /** Guessed song length in seconds — null = not guessed (or rule off) */
  lengthSec: number | null;
  /** Guessed album name, trimmed to MAX_GUESS_TEXT — "" = not guessed */
  album: string;
  titleCorrect: boolean;
  artistCorrect: boolean;
  yearCorrect: boolean | null;
  lengthCorrect: boolean | null;
  albumCorrect: boolean | null;
  /** Tokens actually awarded (0 when the round never reached the reveal) */
  tokens: number;
}

export interface RoundBuzz {
  playerId: string;
  /** Snapshot — the buzzer may have left by the time the log is read */
  playerName: string;
  /** Gap the buzzer claimed; null = the timer ran out without a pick */
  position: number | null;
  /** True when the steal worked and the card moved into the buzzer's timeline */
  stolen: boolean;
  /** True when the "lose-point" rule fired on this buzz */
  penalty: boolean;
}

/**
 * Why a token moved. Tokens are the bitster currency: spent to buzz or skip,
 * earned by guessing — and `delta` says which, so a reader never has to know
 * the sign convention of each reason.
 */
export type TokenReason =
  | "guess-song"
  | "guess-year"
  | "guess-length"
  | "guess-album"
  | "skip"
  | "buzz"
  // Sabotage, paid by the ATTACKER (playerId), suffered by the active player
  | "attack-pressure"
  | "attack-reroll";

export interface RoundToken {
  playerId: string;
  /** Snapshot — the player may have left by the time the log is read */
  playerName: string;
  /** +1 earned, −1 spent */
  delta: number;
  reason: TokenReason;
}

/**
 * A playlist slot that never became a round. Recorded because a song silently
 * vanishing is otherwise indistinguishable from a small playlist — and because
 * these counts are what decides whether the re-roll work in PLAN.md (P5) is
 * worth doing.
 */
export type RerollReason = "unplayable" | "unusable" | "fetch-retry";

export interface RoundReroll {
  /** The playlist slot, so a specific dead track stays findable */
  index: number;
  reason: RerollReason;
}

/** Someone who explicitly waved the placement through instead of buzzing */
export interface RoundPass {
  playerId: string;
  playerName: string;
}

export interface RoundRecord {
  /** 1-based, counts every round including skips and aborts */
  round: number;
  /** Always the REAL song, never the masked one */
  song: Song;
  activePlayerId: string;
  activePlayerName: string;
  outcome: RoundOutcome;
  /** Gap the active player chose — null for timeout/skip/abandon */
  position: number | null;
  /** Placement verdict; null when no placement happened */
  correct: boolean | null;
  /** ms from song start to placement/skip — null when unknown */
  placeMs: number | null;
  guess: RoundGuess | null;
  buzz: RoundBuzz | null;
  /** Every token that moved this round, in the order it moved */
  tokens: RoundToken[];
  /** Slots thrown away while hunting for THIS round's song */
  rerolls: RoundReroll[];
  /** Who passed in the bitster window (empty unless the window ran) */
  passes: RoundPass[];
}

/**
 * Cap for the per-round event arrays. Each one is naturally bounded (pick
 * attempts, players in a room), so this is purely the wire guard: a hostile
 * host must not be able to grow a recap without limit.
 */
export const MAX_ROUND_ENTRIES = 16;

export type RecapReason = "win" | "playlist-exhausted" | "abandoned";

export interface RecapPlayer {
  /** Peer id or `local-…` — NEVER a streaming account id */
  id: string;
  name: string;
  score: number;
  timelineLength: number;
  penalties: number;
  isLocal: boolean;
  stats: PlayerStats;
}

/**
 * End-of-game payload: broadcast to every peer and stored locally.
 * Only ever produced once the game is over — it contains every real year.
 */
export interface GameRecap {
  /** Wire schema version of the recap payload */
  version: number;
  roomCode: string;
  hostId: string;
  startedAt: number;
  endedAt: number;
  endedReason: RecapReason;
  winnerId: string | null;
  playlistName: string | null;
  /** True for the mock/demo playlist — excluded from all-time stats by default */
  demo: boolean;
  settings: GameSettings;
  players: RecapPlayer[];
  rounds: RoundRecord[];
}

export const RECAP_VERSION = 1;
/** Hard bound so a pathological game can't grow the room state without limit */
export const MAX_ROUNDS_PER_GAME = 200;
/** Guess text is user input from the wire — cap it before it is stored */
export const MAX_GUESS_TEXT = 64;

export interface PlayerState {
  id: string;
  name: string;
  score: number;
  timelineLength: number;
  tokens: number;
  isLocal: boolean;
  stats: PlayerStats;
  /** False = their socket dropped and the disconnect grace is running */
  connected: boolean;
  /** Epoch ms (host clock) at which the grace expires — null while connected */
  disconnectedUntil: number | null;
}

export interface GuessResult {
  titleCorrect: boolean;
  artistCorrect: boolean;
  /** null = no year guessed this round */
  yearCorrect: boolean | null;
  /** null = no length guessed, rule off, or the song has no duration */
  lengthCorrect: boolean | null;
  /** null = no album guessed, rule off, or the song has no album name */
  albumCorrect: boolean | null;
  /**
   * What was actually typed. Only attached by the host at the REVEAL — during
   * the bitster window the text itself would hand challengers the answer.
   * Absent from older hosts.
   */
  title?: string;
  artist?: string;
  year?: number | null;
  lengthSec?: number | null;
  album?: string;
}

/**
 * Transport metadata stamped by the host on every outgoing game-state.
 * Injected into buildGameState so game/logic.ts stays free of clock reads.
 */
export interface GameStateMeta {
  /** The host's Date.now() at the moment the state was built */
  hostNow: number;
  /** Monotonic per-message counter (see HostSession.stateVersion) */
  stateVersion: number;
}

export interface GameState {
  roomCode: string;
  phase: Phase;
  players: PlayerState[];
  currentPlayerId: string | null;
  currentSongUri: string | null;
  currentSongId: string | null;
  timelines: Record<string, Song[]>;
  /** Songs each player placed incorrectly (keyed by player ID) */
  failedTimelines: Record<string, Song[]>;
  lastResult: PlacementResult | null;
  hostId: string;
  settings: GameSettings;
  playedSongs: { name: string; artist: string; year: number }[];
  buzzerId: string | null;
  buzzDeadline: number | null;
  placeDeadline: number | null;
  passedIds: string[];
  playlistName: string | null;
  playlistImageUrl: string | null;
  /** Share link for the playlist — null for a random mix or the demo game */
  playlistUrl: string | null;
  playlistTrackCount: number;
  /**
   * Pot summaries — counts and labels only, never tracks (they ARE the
   * answers). Empty unless somebody contributed.
   */
  pot: PotSummary[];
  /**
   * Where the songs come from — peers need it to show the right lobby UI
   * (the pot panel). null = an older host that doesn't send it.
   */
  songSource: SongSource | null;
  guessResult: GuessResult | null;
  /**
   * The host's clock (epoch ms) when this state was built. Peers derive their
   * clock offset from it so buzzDeadline/placeDeadline render against their own
   * clock. null = an older host that doesn't send it.
   */
  hostNow: number | null;
  /**
   * Strictly increasing across every state the host sends. Peers drop states
   * with a version <= the last one they applied. null = an older host.
   */
  stateVersion: number | null;
}
