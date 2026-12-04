import { useCountdown } from "@/components/game/CountdownPill";
import { useThemeStore } from "@/theme/store";
import { useThemeColors } from "@/theme/themedStyles";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet } from "react-native";

const NATIVE_DRIVER = Platform.OS !== "web";

/** Seconds before the deadline at which the screen starts flashing */
const FLASH_WINDOW_S = 10;

interface TimerFlashProps {
  /** Epoch-ms deadline (host clock) — null disarms the flash entirely */
  deadline: number | null;
}

/**
 * Fullscreen red pulse for the last seconds of a timed round — the countdown
 * pill alone is easy to miss across the room. Purely visual: the layer never
 * takes pointer events, and the System tab can switch it off (flashing lights
 * are not for everyone).
 */
export function TimerFlash({ deadline }: TimerFlashProps) {
  const enabled = useThemeStore((s) => s.timerFlash);
  const COLORS = useThemeColors();
  const remaining = useCountdown(enabled ? deadline : null);
  const opacity = useRef(new Animated.Value(0)).current;

  const flashing =
    enabled && remaining !== null && remaining > 0 && remaining <= FLASH_WINDOW_S;

  useEffect(() => {
    if (!flashing) {
      opacity.stopAnimation();
      opacity.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: NATIVE_DRIVER,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 620,
          easing: Easing.in(Easing.quad),
          useNativeDriver: NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [flashing, opacity]);

  if (!flashing) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFillObject,
        { backgroundColor: COLORS.error, opacity, zIndex: 30 },
      ]}
    />
  );
}
