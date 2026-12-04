import { describe, expect, it } from "vitest";
import {
  BIRB_ACCESSORIES,
  BIRB_BODY_COLORS,
  birbFor,
  birbHash,
} from "./avatar";
import {
  applyDecay,
  DECAY_PER_DAY,
  FEED_BOOST,
  feedBirb,
  initialFeedState,
  parseFeedState,
  satietyFor,
} from "./feed";

const HEX = /^#[0-9a-f]{6}$/i;
const DAY = 24 * 60 * 60 * 1000;

describe("birbHash", () => {
  it("is deterministic", () => {
    expect(birbHash("peer-abc")).toBe(birbHash("peer-abc"));
  });

  it("returns an unsigned 32-bit int for any input", () => {
    for (const id of ["", "a", "🐦", "peer-1234567890"]) {
      const h = birbHash(id);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(0xffffffff);
    }
  });
});

describe("birbFor", () => {
  it("same id → same birb, every field", () => {
    expect(birbFor("peer-xyz")).toEqual(birbFor("peer-xyz"));
  });

  it("yields valid colors and known accessories for arbitrary ids", () => {
    for (const id of ["", "a", "peer-1", "peer-2", "😈😈😈", "x".repeat(200)]) {
      const b = birbFor(id);
      expect(BIRB_BODY_COLORS).toContain(b.body);
      expect(BIRB_ACCESSORIES).toContain(b.accessory);
      expect(b.belly).toMatch(HEX);
      expect(b.wing).toMatch(HEX);
      expect(b.beak).toMatch(HEX);
      expect(b.accessoryColor).toMatch(HEX);
      expect(["left", "right"]).toContain(b.facing);
    }
  });

  it("belly is lighter and wing darker than the body", () => {
    const channel = (hex: string) => Number.parseInt(hex.slice(1, 3), 16);
    const b = birbFor("peer-contrast");
    expect(channel(b.belly)).toBeGreaterThan(channel(b.body));
    expect(channel(b.wing)).toBeLessThan(channel(b.body));
  });

  it("spreads across the palette (a full lobby isn't one color)", () => {
    const bodies = new Set<string>();
    for (let i = 0; i < 40; i++) bodies.add(birbFor(`peer-${i}`).body);
    expect(bodies.size).toBeGreaterThanOrEqual(6);
  });

  it("uses both facings", () => {
    const facings = new Set<string>();
    for (let i = 0; i < 40; i++) facings.add(birbFor(`peer-${i}`).facing);
    expect(facings.size).toBe(2);
  });
});

describe("feeding", () => {
  it("decays over days and clamps at 0", () => {
    const t0 = 1_000_000;
    const s = { fullness: 0.8, tickedAt: t0, totalFeeds: 0 };
    const afterOneDay = applyDecay(s, t0 + DAY);
    expect(afterOneDay.fullness).toBeCloseTo(0.8 - DECAY_PER_DAY, 5);
    const afterTenDays = applyDecay(s, t0 + 10 * DAY);
    expect(afterTenDays.fullness).toBe(0);
    expect(afterTenDays.tickedAt).toBe(t0 + 10 * DAY);
  });

  it("re-anchors instead of gaining fullness when the clock goes backwards", () => {
    const s = { fullness: 0.5, tickedAt: 2_000_000, totalFeeds: 0 };
    const back = applyDecay(s, 1_000_000);
    expect(back.fullness).toBe(0.5);
    expect(back.tickedAt).toBe(1_000_000);
  });

  it("feeding adds a boost, counts the snack and clamps at 1", () => {
    const t0 = 1_000_000;
    const s = { fullness: 0.5, tickedAt: t0, totalFeeds: 3 };
    const fed = feedBirb(s, t0);
    expect(fed.fullness).toBeCloseTo(0.5 + FEED_BOOST, 5);
    expect(fed.totalFeeds).toBe(4);

    const stuffed = feedBirb({ ...s, fullness: 0.95 }, t0);
    expect(stuffed.fullness).toBe(1);
  });

  it("feeding applies pending decay first", () => {
    const t0 = 1_000_000;
    const s = { fullness: 0.5, tickedAt: t0, totalFeeds: 0 };
    const fed = feedBirb(s, t0 + DAY);
    expect(fed.fullness).toBeCloseTo(0.5 - DECAY_PER_DAY + FEED_BOOST, 5);
  });

  it("maps fullness to satiety bands", () => {
    expect(satietyFor(0)).toBe("hungry");
    expect(satietyFor(0.29)).toBe("hungry");
    expect(satietyFor(0.5)).toBe("content");
    expect(satietyFor(0.81)).toBe("stuffed");
  });

  it("parses garbage into a fresh state", () => {
    const now = 42;
    expect(parseFeedState(null, now)).toEqual(initialFeedState(now));
    expect(parseFeedState("nope", now)).toEqual(initialFeedState(now));
    expect(
      parseFeedState({ fullness: 99, tickedAt: "x", totalFeeds: -5 }, now),
    ).toEqual({ fullness: 1, tickedAt: now, totalFeeds: 0 });
  });
});
