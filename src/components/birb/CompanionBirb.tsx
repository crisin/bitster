import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { birbFor } from "@/birb/avatar";
import { useGameStore } from "@/game/store";
import { useP2PStore } from "@/p2p/store";
import { useTheme } from "@/theme/themedStyles";
import { FONT } from "@/utils/constants";
import { Birb, type BirbMood } from "./Birb";
import { useBirbLife } from "./useBirbLife";

/** How long a game reaction is held before the birb goes back to its life */
const REACTION_MS = 5000;

/**
 * The companion: YOUR birb (same derivation as your avatar in the player
 * list) free-roaming the game screen. Game events interrupt its little life
 * for a moment — then it shrugs and goes back to being a birb. Purely
 * decorative — the whole layer is pointerEvents="none" and gated behind the
 * theme's `birb` flag.
 */
export function CompanionBirb() {
  const enabled = useTheme().effects.birb;
  const phase = useGameStore((s) => s.phase);
  const lastResult = useGameStore((s) => s.lastResult);
  const guessResult = useGameStore((s) => s.guessResult);
  const myPeerId = useP2PStore((s) => s.myPeerId);

  const avatar = useMemo(() => birbFor(myPeerId ?? "companion"), [myPeerId]);

  // What the game wants the birb to feel right now (null = nothing special)
  let reaction: BirbMood | null = null;
  if (phase === "finished") {
    reaction = "party";
  } else if (phase === "bitster-window") {
    // Someone might steal that card any second now
    reaction = "nervous";
  } else if (phase === "reveal" && lastResult) {
    const guessedSomething =
      guessResult != null &&
      (guessResult.titleCorrect || guessResult.artistCorrect);
    reaction = lastResult.correct || guessedSomething ? "happy" : "sad";
  }

  // Hold the reaction briefly, then release back to idle/free life — a birb
  // doesn't sulk through a whole reveal. The party at the end is forever.
  const [hold, setHold] = useState<BirbMood | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHold(reaction);
    if (reaction && reaction !== "party") {
      timer.current = setTimeout(() => setHold(null), REACTION_MS);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // Keyed on the TRIGGERS, not the derived mood object identity
  }, [phase, lastResult, guessResult, reaction]);

  const { mood, pos, facing } = useBirbLife({ size: 56, hold });

  if (!enabled) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        style={[
          styles.roamer,
          { transform: [{ translateX: pos.x }, { translateY: pos.y }] },
        ]}
      >
        {mood === "sing" && <Text style={styles.notes}>♪ ♫</Text>}
        {mood === "sleepy" && <Text style={styles.notes}>💤</Text>}
        <View style={{ transform: [{ scaleX: facing }] }}>
          <Birb avatar={avatar} size={56} mood={mood} />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  roamer: {
    position: "absolute",
    left: 0,
    top: 0,
    opacity: 0.95,
  },
  notes: {
    position: "absolute",
    top: -10,
    left: 0,
    fontSize: FONT.size.base,
    zIndex: 2,
  },
});
