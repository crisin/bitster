import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, useWindowDimensions } from "react-native";
import type { BirbMood } from "./Birb";

/** Pause between acts — a birb mostly just sits there, that's the charm */
const REST_MIN_MS = 2200;
const REST_MAX_MS = 7000;
/** How long an idle-variant (preen/sing/sleepy) is held before idle returns */
const VARIANT_MIN_MS = 1800;
const VARIANT_MAX_MS = 4200;
/** Travel further than this fraction of the roam width = flying, not hopping */
const FLY_DISTANCE = 220;

export interface BirbLife {
  /** What the birb is doing right now (the external hold wins) */
  mood: BirbMood;
  /** Top-left position inside the roam area — apply as translate transform */
  pos: Animated.ValueXY;
  /** 1 = facing its natural side, -1 = flipped (apply as extra scaleX) */
  facing: 1 | -1;
}

interface BirbLifeOptions {
  /** Square size of the birb — keeps it inside the roam bounds */
  size: number;
  /**
   * External mood (game events, feeding). While set, the birb stands still
   * and emotes; when it clears, the free life resumes — THE way back to idle.
   */
  hold?: BirbMood | null;
  /**
   * Keep out of a centered column (the home screen's form). The birb then
   * roams the edges and the bottom strip instead of parking on buttons.
   */
  avoidCenterColumn?: boolean;
}

/**
 * The free-birb brain: wander somewhere (hop for short trips, fly for long
 * ones), rest, occasionally sing/preen/doze — and always drift back to idle.
 * Pure decoration driven by timers; everything stops on unmount.
 */
export function useBirbLife({
  size,
  hold = null,
  avoidCenterColumn = false,
}: BirbLifeOptions): BirbLife {
  const { width, height } = useWindowDimensions();
  const [mood, setMood] = useState<BirbMood>("idle");
  const [facing, setFacing] = useState<1 | -1>(1);

  // Roam area: full window minus margins; start perched bottom-right
  const maxX = Math.max(0, width - size - 16);
  const maxY = Math.max(0, height - size - 24);
  const pos = useRef(
    new Animated.ValueXY({ x: maxX, y: maxY }),
  ).current;
  const at = useRef({ x: maxX, y: maxY });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const walk = useRef<Animated.CompositeAnimation | null>(null);
  // Bounds live in a ref so the running loop sees rotations/resizes
  const bounds = useRef({ maxX, maxY, width });
  bounds.current = { maxX, maxY, width };

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    walk.current?.stop();
    walk.current = null;
  }, []);

  useEffect(() => {
    if (hold) {
      // Something real is happening — freeze the free life and emote
      clear();
      return;
    }

    let alive = true;
    const later = (ms: number, fn: () => void) => {
      timer.current = setTimeout(() => {
        if (alive) fn();
      }, ms);
    };
    const rand = (min: number, max: number) =>
      min + Math.random() * (max - min);

    const rest = () => {
      setMood("idle");
      later(rand(REST_MIN_MS, REST_MAX_MS), act);
    };

    const act = () => {
      const roll = Math.random();
      if (roll < 0.55) {
        move();
      } else {
        const variant: BirbMood =
          roll < 0.75 ? "preen" : roll < 0.9 ? "sing" : "sleepy";
        setMood(variant);
        later(rand(VARIANT_MIN_MS, VARIANT_MAX_MS), rest);
      }
    };

    const move = () => {
      const b = bounds.current;
      let x = rand(0, b.maxX);
      let y = rand(0, b.maxY);
      if (avoidCenterColumn) {
        // The home form sits in a centered column — over it, stay low
        const center = b.width / 2;
        if (Math.abs(x + size / 2 - center) < 230) {
          y = rand(b.maxY * 0.82, b.maxY);
        }
      }
      const dist = Math.hypot(x - at.current.x, y - at.current.y);
      if (dist < 24) {
        rest();
        return;
      }
      setFacing(x >= at.current.x ? 1 : -1);
      const fly = dist > FLY_DISTANCE;
      setMood(fly ? "flying" : "hop");
      const anim = Animated.timing(pos, {
        toValue: { x, y },
        duration: dist * (fly ? 3.2 : 6.5),
        easing: Easing.inOut(Easing.quad),
        // ValueXY drives layout-ish transforms on both children — keep JS
        // driver so web and native behave the same here
        useNativeDriver: false,
      });
      walk.current = anim;
      anim.start(({ finished }) => {
        walk.current = null;
        at.current = { x, y };
        if (finished && alive) rest();
      });
    };

    // Ease back in after a hold instead of instantly scurrying off
    later(1200, act);
    return () => {
      alive = false;
      clear();
    };
  }, [hold, avoidCenterColumn, size, pos, clear]);

  return { mood: hold ?? mood, pos, facing };
}
