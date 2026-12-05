import type { PotContribution, PotSummary, Song } from "./types";
import {
  MAX_POT_LABELS_PER_PLAYER,
  MAX_POT_LABEL_LENGTH,
  MAX_POT_TOTAL,
  MAX_POT_TRACKS_PER_PLAYER,
} from "./types";

/**
 * The shared playlist pot — pure Room-side logic, no I/O.
 *
 * Mixing applies the same "keep it fun" caps as the Surprise-Me pool
 * (src/streaming/providers/spotify/randomPool.ts), extended by a per-SOURCE
 * cap: no single contributor may dominate the game, the game is ABOUT years so
 * no decade may swallow the pot, and two songs by the same act is plenty.
 */

/** Same rule as randomPool.ts — kept in lockstep deliberately */
const MAX_PER_ARTIST = 2;
/** At most this share of the mixed pool from one decade */
const DECADE_SHARE = 0.35;
/**
 * At most this share of the mixed pool from one CONTRIBUTOR — but never less
 * than an equal split, so two players may still fill half the pot each.
 */
const SOURCE_SHARE = 0.25;

/** First name before the comma — "Eminem, Rihanna" and "Eminem" are one act */
function primaryArtist(artist: string): string {
  return artist.split(",")[0]!.trim().toLowerCase();
}

function decadeOf(year: number): number {
  return Math.floor(year / 10) * 10;
}

/** Fisher-Yates with an injectable rng so the mix is testable */
function shuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Merge one batch of tracks into a player's pile. Pure: returns the new pot.
 * Dedupes by track id within the pile, caps the pile at
 * MAX_POT_TRACKS_PER_PLAYER and the label list at MAX_POT_LABELS_PER_PLAYER —
 * whatever the wire managed to deliver.
 */
export function addPotTracks(
  pot: PotContribution[],
  playerId: string,
  playerName: string,
  label: string,
  tracks: Song[],
): PotContribution[] {
  const cleanLabel = label.trim().slice(0, MAX_POT_LABEL_LENGTH);
  const existing = pot.find((c) => c.playerId === playerId);
  const base = existing ?? { playerId, playerName, labels: [], tracks: [] };

  const seen = new Set(base.tracks.map((t) => t.id));
  const merged = [...base.tracks];
  for (const track of tracks) {
    if (merged.length >= MAX_POT_TRACKS_PER_PLAYER) break;
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    merged.push(track);
  }

  const labels =
    cleanLabel.length > 0 && !base.labels.includes(cleanLabel)
      ? [...base.labels, cleanLabel].slice(0, MAX_POT_LABELS_PER_PLAYER)
      : base.labels;

  const next: PotContribution = {
    ...base,
    // The latest join wins the name — players can rename between contributions
    playerName,
    labels,
    tracks: merged,
  };
  return existing
    ? pot.map((c) => (c.playerId === playerId ? next : c))
    : [...pot, next];
}

/** Take a player's pile out of the pot (leave, or "clear my contribution") */
export function removePotContribution(
  pot: PotContribution[],
  playerId: string,
): PotContribution[] {
  return pot.filter((c) => c.playerId !== playerId);
}

/** What the broadcast is allowed to say about the pot: counts, never tracks */
export function potSummaries(pot: PotContribution[]): PotSummary[] {
  return pot.map((c) => ({
    playerId: c.playerId,
    playerName: c.playerName,
    count: c.tracks.length,
    labels: c.labels,
  }));
}

/**
 * Who contributed each song. A song can sit in several piles (two players,
 * same favorite) — then EVERY one of them knows the answer, so the fairness
 * rules must treat them all as owners.
 */
export function potOwners(pot: PotContribution[]): Map<string, Set<string>> {
  const owners = new Map<string, Set<string>>();
  for (const c of pot) {
    for (const track of c.tracks) {
      let set = owners.get(track.id);
      if (!set) {
        set = new Set();
        owners.set(track.id, set);
      }
      set.add(c.playerId);
    }
  }
  return owners;
}

/**
 * Mix the pot into one game pool. Interleaves the (shuffled) piles round-robin
 * so the source balance is baked in before any cap bites, then applies the
 * sampling caps from randomPool.ts plus the per-source cap. Duplicate songs
 * across piles survive only once.
 */
export function mixPot(
  pot: PotContribution[],
  rng: () => number = Math.random,
): Song[] {
  const piles = pot
    .filter((c) => c.tracks.length > 0)
    .map((c) => ({
      playerId: c.playerId,
      tracks: shuffle(c.tracks, rng),
    }));
  if (piles.length === 0) return [];

  const distinct = new Set(piles.flatMap((p) => p.tracks.map((t) => t.id)))
    .size;
  const target = Math.min(distinct, MAX_POT_TOTAL);
  const decadeCap = Math.max(1, Math.ceil(target * DECADE_SHARE));
  const sourceCap = Math.max(
    1,
    Math.ceil(target * Math.max(SOURCE_SHARE, 1 / piles.length)),
  );

  const perArtist = new Map<string, number>();
  const perDecade = new Map<number, number>();
  const perSource = new Map<string, number>();
  const seen = new Set<string>();
  const out: Song[] = [];

  // Round-robin across the piles, shuffled order per lap
  const maxLen = Math.max(...piles.map((p) => p.tracks.length));
  for (let i = 0; i < maxLen && out.length < target; i++) {
    for (const pile of shuffle(piles, rng)) {
      if (out.length >= target) break;
      const track = pile.tracks[i];
      if (!track) continue;
      if (seen.has(track.id)) continue;
      // Spotify junk release dates, and years that were never revealed
      if (track.year < 1900) continue;
      if ((perSource.get(pile.playerId) ?? 0) >= sourceCap) continue;
      const artist = primaryArtist(track.artist);
      if ((perArtist.get(artist) ?? 0) >= MAX_PER_ARTIST) continue;
      const decade = decadeOf(track.year);
      if ((perDecade.get(decade) ?? 0) >= decadeCap) continue;

      seen.add(track.id);
      perSource.set(pile.playerId, (perSource.get(pile.playerId) ?? 0) + 1);
      perArtist.set(artist, (perArtist.get(artist) ?? 0) + 1);
      perDecade.set(decade, (perDecade.get(decade) ?? 0) + 1);
      out.push(track);
    }
  }

  // The interleave is already random per lap, but early laps still cluster at
  // the front — one final shuffle so round order carries no source signal.
  return shuffle(out, rng);
}
