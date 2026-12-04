import { describe, expect, it } from "vitest";
import { parseLook, presetLookFor, resolveTheme, resolveThemeCached } from "./look";
import { getTheme } from "./themes";

describe("presetLookFor", () => {
  it("derives the look from the built-in theme's effects", () => {
    const rave = presetLookFor("rave");
    expect(rave.effects.pulse).toBe(true);
    expect(rave.effects.glow).toBe(true);
    expect(rave.effects.floaties).toBe("🪩🔊⚡🎉");
    expect(rave.effects.melt).toBe(false);
    expect(rave.accent).toBeNull();
  });

  it("returns a stable identity — these feed zustand selectors", () => {
    expect(presetLookFor("trippy")).toBe(presetLookFor("trippy"));
  });

  it("gives the custom theme a blank slate (except the default-on birb)", () => {
    const { birb, ...rest } = presetLookFor("custom").effects;
    expect(Object.values(rest).every((v) => v === false || v === "")).toBe(true);
    expect(birb).toBe(true);
  });
});

describe("resolveTheme", () => {
  it("returns the pristine preset when no look exists", () => {
    expect(resolveTheme("neon", undefined)).toBe(getTheme("neon"));
  });

  it("applies an accent override including derived colors", () => {
    const look = { ...presetLookFor("classic"), accent: "#00b8d9" };
    const theme = resolveTheme("classic", look);
    expect(theme.colors.accent).toBe("#00b8d9");
    expect(theme.colors.borderFocused).toBe("#00b8d9");
    expect(theme.colors.accentLight).toContain("0, 184, 217");
    // The rest of the palette is untouched
    expect(theme.colors.bgPrimary).toBe(getTheme("classic")!.colors.bgPrimary);
  });

  it("lets a tweak switch effects on any built-in theme", () => {
    const look = {
      ...presetLookFor("minimal"),
      effects: { ...presetLookFor("minimal").effects, rainbow: true, shader: "kaleido" },
    };
    const theme = resolveTheme("minimal", look);
    expect(theme.effects.rainbow).toBe(true);
    expect(theme.effects.shader).toBe("kaleido");
    // resolveTheme must not mutate the preset it starts from
    expect(getTheme("minimal")!.effects.rainbow).toBe(false);
  });

  it("derives the whole depth stack from one background pick", () => {
    const look = { ...presetLookFor("classic"), background: "#101018" };
    const theme = resolveTheme("classic", look);
    expect(theme.colors.bgPrimary).toBe("#101018");
    // Surfaces lift OFF the background instead of coming from the preset
    expect(theme.colors.bgCard).not.toBe(getTheme("classic")!.colors.bgCard);
    expect(theme.colors.bgCard).not.toBe("#101018");
    expect(theme.statusBar).toBe("light");
    // A light background flips the depth direction and the status bar
    const light = resolveTheme("classic", {
      ...presetLookFor("classic"),
      background: "#fafafa",
    });
    expect(light.statusBar).toBe("dark");
  });

  it("derives secondary text from the chosen text color", () => {
    const look = {
      ...presetLookFor("classic"),
      background: "#000000",
      textColor: "#ffe8c8",
    };
    const theme = resolveTheme("classic", look);
    expect(theme.colors.textPrimary).toBe("#ffe8c8");
    // Secondary sits between text and background — readable on exactly this bg
    expect(theme.colors.textSecondary).not.toBe("#ffe8c8");
    expect(theme.colors.textSecondary).not.toBe(
      getTheme("classic")!.colors.textSecondary,
    );
  });

  it("builds custom from the neutral base palettes", () => {
    const dark = resolveTheme("custom", undefined);
    expect(dark.id).toBe("custom");
    expect(dark.colors.bgPrimary).toBe(getTheme("classic")!.colors.bgPrimary);
    const light = resolveTheme("custom", {
      ...presetLookFor("custom"),
      base: "light",
    });
    expect(light.colors.bgPrimary).toBe(getTheme("minimal")!.colors.bgPrimary);
  });
});

describe("resolveThemeCached", () => {
  it("returns the SAME object when only intensities or the guard change", () => {
    const look = presetLookFor("classic");
    const a = resolveThemeCached("classic", { ...look, shaderIntensity: 0.2 });
    const b = resolveThemeCached("classic", {
      ...look,
      shaderIntensity: 0.9,
      meltIntensity: 0.1,
      shaderGuard: false,
    });
    // Identity, not equality — this is what keeps a slider drag from
    // re-rendering every themed component in the app
    expect(b).toBe(a);
  });

  it("returns a new object when the palette actually changes", () => {
    const look = presetLookFor("classic");
    const a = resolveThemeCached("classic", look);
    const b = resolveThemeCached("classic", { ...look, accent: "#00b8d9" });
    expect(b).not.toBe(a);
    expect(b.colors.accent).toBe("#00b8d9");
    // Effects toggles are palette-relevant too (they land in Theme.effects)
    const c = resolveThemeCached("classic", {
      ...look,
      accent: "#00b8d9",
      effects: { ...look.effects, rainbow: true },
    });
    expect(c).not.toBe(b);
    expect(c.effects.rainbow).toBe(true);
  });
});

describe("parseLook", () => {
  it("falls back to the preset field-by-field", () => {
    const parsed = parseLook({ effects: { melt: true } }, "rave");
    expect(parsed?.effects.melt).toBe(true);
    // Untouched fields come from the preset, not from hard-coded defaults
    expect(parsed?.effects.pulse).toBe(true);
    expect(parsed?.effects.floaties).toBe("🪩🔊⚡🎉");
  });

  it("rejects garbage wholesale but sanitizes fields", () => {
    expect(parseLook("nonsense", "classic")).toBeNull();
    const parsed = parseLook(
      { accent: "not-a-color", shaderIntensity: 99 },
      "classic",
    );
    expect(parsed?.accent).toBeNull();
    expect(parsed?.shaderIntensity).toBe(1);
  });

  it("keeps the guard on unless it was explicitly off", () => {
    expect(parseLook({}, "classic")?.shaderGuard).toBe(true);
    expect(parseLook({ shaderGuard: false }, "classic")?.shaderGuard).toBe(false);
  });
});
