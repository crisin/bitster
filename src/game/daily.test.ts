import { describe, expect, it } from "vitest";
import {
  createDaily,
  currentDailySong,
  dailyGrid,
  dailyKey,
  dailyScore,
  daySeed,
  demoDailySongs,
  mulberry32,
  nextDaily,
  placeDaily,
  seededShuffle,
  DAILY_SONG_COUNT,
} from "./daily";
import type { Song } from "./types";

const song = (id: string, year: number): Song => ({
  id,
  uri: `mock:${id}`,
  name: `Song ${id}`,
  artist: `Artist ${id}`,
  year,
});

describe("daily seed", () => {
  it("same key, same seed; different key, different seed", () => {
    expect(daySeed("2026-12-04")).toBe(daySeed("2026-12-04"));
    expect(daySeed("2026-12-04")).not.toBe(daySeed("2026-12-05"));
  });

  it("dailyKey formats a local calendar day", () => {
    expect(dailyKey(new Date(2026, 11, 4))).toBe("2026-12-04");
    expect(dailyKey(new Date(2026, 0, 9))).toBe("2026-01-09");
  });

  it("seededShuffle is deterministic and keeps all items", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = seededShuffle(items, mulberry32(42));
    const b = seededShuffle(items, mulberry32(42));
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
  });

  it("demo dive deals the same hand for the same day", () => {
    const a = demoDailySongs("2026-12-04");
    const b = demoDailySongs("2026-12-04");
    expect(a.map((s) => s.id)).toEqual(b.map((s) => s.id));
    expect(a).toHaveLength(DAILY_SONG_COUNT);
    // No duplicate songs in one hand
    expect(new Set(a.map((s) => s.id)).size).toBe(a.length);
  });
});

describe("daily run", () => {
  it("plays a full dive: correct cards stay, wrong ones are discarded", () => {
    let state = createDaily(
      [song("a", 1990), song("b", 1970), song("c", 2010)],
      "2026-12-04",
    );
    expect(currentDailySong(state)?.id).toBe("a");

    // First card is free
    state = placeDaily(state, 0);
    expect(state.lastResult?.correct).toBe(true);
    state = nextDaily(state);

    // 1970 placed AFTER 1990 — wrong, card discarded
    state = placeDaily(state, 1);
    expect(state.lastResult?.correct).toBe(false);
    expect(state.timeline.map((s) => s.id)).toEqual(["a"]);
    state = nextDaily(state);

    // 2010 after 1990 — right
    state = placeDaily(state, 1);
    expect(state.lastResult?.correct).toBe(true);
    state = nextDaily(state);

    expect(state.phase).toBe("finished");
    expect(dailyScore(state)).toEqual({ score: 2, total: 3 });
    expect(dailyGrid(state)).toBe("🟩🟥🟩");
    expect(currentDailySong(state)).toBeNull();
  });

  it("refuses out-of-range gaps and placing outside the playing phase", () => {
    let state = createDaily([song("a", 1990), song("b", 2000)], "2026-12-04");
    expect(() => placeDaily(state, -1)).toThrow();
    expect(() => placeDaily(state, 1)).toThrow(); // empty timeline has only gap 0
    state = placeDaily(state, 0);
    expect(() => placeDaily(state, 0)).toThrow(); // reveal, not playing
    expect(() => nextDaily(placeDaily(nextDaily(state), 0))).not.toThrow();
  });

  it("needs at least one song", () => {
    expect(() => createDaily([], "2026-12-04")).toThrow();
  });
});
