import { describe, expect, it } from "vitest";
import {
  addPotTracks,
  mixPot,
  potOwners,
  potSummaries,
  removePotContribution,
} from "./pot";
import type { PotContribution, Song } from "./types";
import {
  MAX_POT_LABELS_PER_PLAYER,
  MAX_POT_TRACKS_PER_PLAYER,
} from "./types";

function song(id: string, year: number, artist = `artist-${id}`): Song {
  return {
    id,
    uri: `spotify:track:${id}`,
    name: `Song ${id}`,
    artist,
    year,
  };
}

/** Spread years across decades so the decade cap never bites by accident */
function songs(prefix: string, count: number): Song[] {
  return Array.from({ length: count }, (_, i) =>
    song(`${prefix}-${i}`, 1950 + ((i * 7) % 70)),
  );
}

/** Deterministic rng — mixPot must be testable without luck */
function seededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("addPotTracks", () => {
  it("creates a pile, merges follow-ups and dedupes by track id", () => {
    let pot = addPotTracks([], "p1", "Alice", "Road Trip", [
      song("a", 1990),
      song("b", 2000),
    ]);
    pot = addPotTracks(pot, "p1", "Alice", "Gym", [
      song("b", 2000), // duplicate — must not count twice
      song("c", 2010),
    ]);
    expect(pot).toHaveLength(1);
    expect(pot[0].tracks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(pot[0].labels).toEqual(["Road Trip", "Gym"]);
  });

  it("caps a pile at MAX_POT_TRACKS_PER_PLAYER", () => {
    const pot = addPotTracks(
      [],
      "p1",
      "Alice",
      "Huge",
      songs("x", MAX_POT_TRACKS_PER_PLAYER + 50),
    );
    expect(pot[0].tracks).toHaveLength(MAX_POT_TRACKS_PER_PLAYER);
  });

  it("caps the label list and skips duplicate labels", () => {
    let pot: PotContribution[] = [];
    for (let i = 0; i < MAX_POT_LABELS_PER_PLAYER + 5; i++) {
      pot = addPotTracks(pot, "p1", "Alice", `List ${i}`, [song(`s${i}`, 1990)]);
    }
    pot = addPotTracks(pot, "p1", "Alice", "List 0", [song("dup", 1991)]);
    expect(pot[0].labels.length).toBeLessThanOrEqual(MAX_POT_LABELS_PER_PLAYER);
    expect(pot[0].labels.filter((l) => l === "List 0")).toHaveLength(1);
  });

  it("keeps piles per player and removePotContribution takes one out", () => {
    let pot = addPotTracks([], "p1", "Alice", "A", [song("a", 1990)]);
    pot = addPotTracks(pot, "p2", "Bob", "B", [song("b", 2000)]);
    expect(pot).toHaveLength(2);
    pot = removePotContribution(pot, "p1");
    expect(pot).toHaveLength(1);
    expect(pot[0].playerId).toBe("p2");
  });
});

describe("potSummaries / potOwners", () => {
  it("summaries carry counts and labels but never tracks", () => {
    const pot = addPotTracks([], "p1", "Alice", "Mix", [
      song("a", 1990),
      song("b", 2000),
    ]);
    const summaries = potSummaries(pot);
    expect(summaries).toEqual([
      { playerId: "p1", playerName: "Alice", count: 2, labels: ["Mix"] },
    ]);
    // The whole point: no track data in what gets broadcast
    expect(JSON.stringify(summaries)).not.toContain("Song a");
  });

  it("owners map lists EVERY contributor of a shared song", () => {
    let pot = addPotTracks([], "p1", "Alice", "A", [song("shared", 1999)]);
    pot = addPotTracks(pot, "p2", "Bob", "B", [
      song("shared", 1999),
      song("own", 2005),
    ]);
    const owners = potOwners(pot);
    expect([...(owners.get("shared") ?? [])].sort()).toEqual(["p1", "p2"]);
    expect([...(owners.get("own") ?? [])]).toEqual(["p2"]);
  });
});

describe("mixPot", () => {
  it("mixes every contributor in and drops cross-pile duplicates", () => {
    let pot = addPotTracks([], "p1", "Alice", "A", [
      song("a1", 1965),
      song("both", 1999),
    ]);
    pot = addPotTracks(pot, "p2", "Bob", "B", [
      song("b1", 1983),
      song("both", 1999),
    ]);
    const mix = mixPot(pot, seededRng());
    const ids = mix.map((t) => t.id).sort();
    expect(ids).toEqual(["a1", "b1", "both"]);
  });

  it("caps songs per artist like the random pool does", () => {
    const tracks = Array.from({ length: 10 }, (_, i) =>
      song(`same-${i}`, 1950 + i * 7, "The Repeaters"),
    );
    const pot = addPotTracks([], "p1", "Alice", "A", tracks);
    const mix = mixPot(pot, seededRng());
    expect(mix.filter((t) => t.artist === "The Repeaters")).toHaveLength(2);
  });

  it("treats 'Eminem, Rihanna' and 'Eminem' as one act", () => {
    const pot = addPotTracks([], "p1", "Alice", "A", [
      song("e1", 1999, "Eminem"),
      song("e2", 2005, "Eminem, Rihanna"),
      song("e3", 2013, "Eminem, Dido"),
    ]);
    const mix = mixPot(pot, seededRng());
    expect(mix).toHaveLength(2);
  });

  it("no decade swallows the pot", () => {
    // 40 nineties songs + 20 spread elsewhere → the 90s must be capped
    const nineties = Array.from({ length: 40 }, (_, i) =>
      song(`n${i}`, 1990 + (i % 10)),
    );
    const spread = Array.from({ length: 20 }, (_, i) =>
      song(`s${i}`, 1950 + ((i * 13) % 40)),
    );
    const pot = addPotTracks([], "p1", "Alice", "A", [...nineties, ...spread]);
    const mix = mixPot(pot, seededRng());
    const ninetiesCount = mix.filter(
      (t) => t.year >= 1990 && t.year < 2000,
    ).length;
    // The cap is 35% of the TARGET (60 distinct tracks here)
    expect(ninetiesCount).toBeLessThanOrEqual(Math.ceil(60 * 0.35));
    expect(ninetiesCount).toBeLessThan(40);
  });

  it("one contributor cannot dominate a crowded pot", () => {
    let pot = addPotTracks([], "whale", "Walter", "Dump", songs("w", 180));
    pot = addPotTracks(pot, "p2", "Bob", "B", songs("b", 30));
    pot = addPotTracks(pot, "p3", "Cara", "C", songs("c", 30));
    pot = addPotTracks(pot, "p4", "Dana", "D", songs("d", 30));
    pot = addPotTracks(pot, "p5", "Eli", "E", songs("e", 30));
    const mix = mixPot(pot, seededRng());
    const whale = mix.filter((t) => t.id.startsWith("w-")).length;
    // 5 sources → the share cap (25% of the 300-track target) applies
    expect(whale).toBeLessThanOrEqual(Math.ceil(300 * 0.25));
    expect(whale).toBeLessThan(180);
    // The small piles still make it in
    expect(mix.some((t) => t.id.startsWith("b-"))).toBe(true);
  });

  it("with two players an equal split is still allowed", () => {
    let pot = addPotTracks([], "p1", "Alice", "A", songs("a", 40));
    pot = addPotTracks(pot, "p2", "Bob", "B", songs("b", 40));
    const mix = mixPot(pot, seededRng());
    // The 25% share would cripple a duo — equal split must win
    expect(mix.length).toBeGreaterThan(40);
  });

  it("drops junk release years", () => {
    const pot = addPotTracks([], "p1", "Alice", "A", [
      song("junk", 0),
      song("ok", 1999),
    ]);
    const mix = mixPot(pot, seededRng());
    expect(mix.map((t) => t.id)).toEqual(["ok"]);
  });

  it("returns [] for an empty pot", () => {
    expect(mixPot([], seededRng())).toEqual([]);
  });
});
