/**
 * Companion birb feeding — koi-pond style: tap, toss food, birb pecks,
 * gets fuller and happier; hunger creeps back over days. Purely cosmetic,
 * local to this device, no rewards attached (deliberately not pay-to-win —
 * or win-anything).
 *
 * The math lives here, pure and testable; AsyncStorage wrappers at the end.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

export interface BirbFeedState {
  /** 0 = ravenous, 1 = stuffed */
  fullness: number;
  /** Last time decay was applied (ms epoch) */
  tickedAt: number;
  /** Lifetime snacks, for bragging rights */
  totalFeeds: number;
}

/** Fullness lost per day of neglect — empty again after ~3 days */
export const DECAY_PER_DAY = 0.35;
/** One snack's worth of fullness */
export const FEED_BOOST = 0.15;

const DAY_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = "birbFeed";

export type BirbSatiety = "hungry" | "content" | "stuffed";

export function initialFeedState(now: number): BirbFeedState {
  return { fullness: 0.5, tickedAt: now, totalFeeds: 0 };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Advance time: hunger decays linearly with the days since the last tick */
export function applyDecay(state: BirbFeedState, now: number): BirbFeedState {
  const elapsed = now - state.tickedAt;
  // Clock went backwards (reboot, timezone shenanigans): just re-anchor
  if (elapsed <= 0) return { ...state, tickedAt: now };
  const lost = (elapsed / DAY_MS) * DECAY_PER_DAY;
  return {
    ...state,
    fullness: clamp01(state.fullness - lost),
    tickedAt: now,
  };
}

/** One snack: decay first so a stale state can't overshoot */
export function feedBirb(state: BirbFeedState, now: number): BirbFeedState {
  const current = applyDecay(state, now);
  return {
    ...current,
    fullness: clamp01(current.fullness + FEED_BOOST),
    totalFeeds: current.totalFeeds + 1,
  };
}

export function satietyFor(fullness: number): BirbSatiety {
  if (fullness < 0.3) return "hungry";
  if (fullness > 0.8) return "stuffed";
  return "content";
}

/** Parse whatever storage returns; anything broken hatches a fresh birb */
export function parseFeedState(raw: unknown, now: number): BirbFeedState {
  if (typeof raw !== "object" || raw === null) return initialFeedState(now);
  const v = raw as Partial<BirbFeedState>;
  const num = (x: unknown, fb: number): number =>
    typeof x === "number" && Number.isFinite(x) ? x : fb;
  return {
    fullness: clamp01(num(v.fullness, 0.5)),
    tickedAt: num(v.tickedAt, now),
    totalFeeds: Math.max(0, Math.floor(num(v.totalFeeds, 0))),
  };
}

// ---------------------------------------------------------------------------
// Storage (best-effort, like the theme store)

export async function loadFeedState(now: number): Promise<BirbFeedState> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (!stored) return initialFeedState(now);
    return applyDecay(parseFeedState(JSON.parse(stored), now), now);
  } catch {
    return initialFeedState(now);
  }
}

export function saveFeedState(state: BirbFeedState): void {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {
    /* persistence is best-effort */
  });
}
