/**
 * Birb avatars — pure derivation, no I/O, no stores.
 *
 * Every player gets a little bird, deterministically derived from their peer
 * id. No new wire field needed: the same id always hatches the same birb on
 * every device, so the avatar travels "for free" with the player list.
 */

import { mixHex } from "@/theme/look";

export type BirbAccessory =
  | "none"
  | "cap"
  | "bow"
  | "headphones"
  | "sunglasses"
  | "sprout"
  | "scarf";

export interface BirbAvatar {
  /** Main plumage */
  body: string;
  /** Lighter chest patch, derived from the body color */
  belly: string;
  /** Slightly darker wing, derived from the body color */
  wing: string;
  /** Beak + feet */
  beak: string;
  accessory: BirbAccessory;
  /** Accessory tint (bows, caps, scarves come in their own colors) */
  accessoryColor: string;
  /** Mirror the bird so a lobby isn't a row of identical poses */
  facing: "left" | "right";
}

/**
 * Hand-picked plumage palette — saturated enough to tell apart at 20px,
 * friendly enough for the UwU theme. Order matters only for determinism.
 */
export const BIRB_BODY_COLORS = [
  "#e8554d", // robin red
  "#f0883a", // oriole orange
  "#f2c14e", // canary yellow
  "#8fc93a", // budgie green
  "#3fb57f", // jade
  "#45c4d6", // kingfisher teal
  "#4f8ef7", // bluebird
  "#7a6ff0", // violet
  "#b45fd6", // orchid
  "#f06eaa", // flamingo pink
  "#9a8066", // sparrow brown
  "#8a93a6", // city pigeon
] as const;

export const BIRB_ACCESSORIES: readonly BirbAccessory[] = [
  "none",
  "cap",
  "bow",
  "headphones",
  "sunglasses",
  "sprout",
  "scarf",
] as const;

const ACCESSORY_COLORS = [
  "#ff5d7e",
  "#ffd166",
  "#4f8ef7",
  "#3fb57f",
  "#b45fd6",
  "#f0883a",
] as const;

const BEAK_COLORS = ["#f5a623", "#f08a3a", "#ffc14e"] as const;

/** FNV-1a 32-bit — tiny, stable, good enough spread for cosmetic hashing */
export function birbHash(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The one entry point: peer id → birb. Pure and total — any string (even "")
 * yields a valid avatar, and the same string always yields the same one.
 */
export function birbFor(id: string): BirbAvatar {
  const h = birbHash(id);
  const body = BIRB_BODY_COLORS[h % BIRB_BODY_COLORS.length];
  // Independent bit ranges so body/accessory/facing don't correlate
  const accessory =
    BIRB_ACCESSORIES[Math.floor(h / 256) % BIRB_ACCESSORIES.length];
  const accessoryColor =
    ACCESSORY_COLORS[Math.floor(h / 4096) % ACCESSORY_COLORS.length];
  const beak = BEAK_COLORS[Math.floor(h / 65536) % BEAK_COLORS.length];
  return {
    body,
    belly: mixHex(body, "#ffffff", 0.52),
    wing: mixHex(body, "#000000", 0.22),
    beak,
    accessory,
    accessoryColor,
    facing: (h & 0x8000) === 0 ? "left" : "right",
  };
}
