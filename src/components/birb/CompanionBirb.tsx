import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { birbFor } from "@/birb/avatar";
import { useGameStore } from "@/game/store";
import { useP2PStore } from "@/p2p/store";
import { useTheme } from "@/theme/themedStyles";
import { LAYOUT, SPACE } from "@/utils/constants";
import { Birb, type BirbMood } from "./Birb";

/**
 * The companion: YOUR birb (same derivation as your avatar in the player
 * list) living in the corner of the game screen, reacting to whatever the
 * game-state broadcast says is happening. Purely decorative — the whole
 * layer is pointerEvents="none" and gated behind the theme's `birb` flag.
 */
export function CompanionBirb() {
  const enabled = useTheme().effects.birb;
  const phase = useGameStore((s) => s.phase);
  const lastResult = useGameStore((s) => s.lastResult);
  const guessResult = useGameStore((s) => s.guessResult);
  const myPeerId = useP2PStore((s) => s.myPeerId);

  const avatar = useMemo(() => birbFor(myPeerId ?? "companion"), [myPeerId]);

  if (!enabled) return null;

  let mood: BirbMood = "idle";
  if (phase === "finished") {
    mood = "party";
  } else if (phase === "bitster-window") {
    // Someone might steal that card any second now
    mood = "nervous";
  } else if (phase === "reveal" && lastResult) {
    const guessedSomething =
      guessResult != null && (guessResult.titleCorrect || guessResult.artistCorrect);
    mood = lastResult.correct || guessedSomething ? "happy" : "sad";
  }

  return (
    <View style={styles.corner} pointerEvents="none">
      <Birb avatar={avatar} size={56} mood={mood} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Perched just under the header, out of the way of every action button
  corner: {
    position: "absolute",
    right: SPACE.md,
    top: LAYOUT.headerHeight + SPACE.sm,
    zIndex: 10,
    opacity: 0.95,
  },
});
