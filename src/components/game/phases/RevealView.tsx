import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated, Platform } from "react-native";
import { useGameStore } from "@/game/store";
import { GuessVerdict } from "@/components/game/GuessVerdict";
import { RevealCard } from "@/components/game/RevealCard";
import { SaveTrackButton } from "@/components/game/SaveTrackButton";
import { AllPlayerTimelines } from "@/components/game/AllPlayerTimelines";
import { createThemedStyles } from "@/theme/themedStyles";
import { DISPLAY_FONT, SPACE } from "@/utils/constants";

const NATIVE_DRIVER = Platform.OS !== "web";

/** When the outcome line lands — right after the card flip + verdict stamp */
const OUTCOME_DELAY_MS = 1400;

export function RevealView() {
  const styles = useStyles();
  const lastResult = useGameStore((s) => s.lastResult);
  const players = useGameStore((s) => s.players);
  const currentPlayerId = useGameStore((s) => s.currentPlayerId);

  // The outcome drops in AFTER the card flip so it doesn't spoil the moment —
  // but once it's there, it's the biggest thing on the screen.
  const outcomeIn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    outcomeIn.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(OUTCOME_DELAY_MS),
      Animated.spring(outcomeIn, {
        toValue: 1,
        friction: 6,
        tension: 110,
        useNativeDriver: NATIVE_DRIVER,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [outcomeIn, lastResult]);

  if (!lastResult) return null;

  // The guess is always the round's active player's — the answer is public
  // now, so everyone gets to see how close they came. Always by name: with
  // pass-and-play on the host device, "you" is ambiguous.
  const guesser = players.find((p) => p.id === currentPlayerId);

  // undefined = an older host that doesn't report the winner at all; null = it
  // reported that nobody kept the card. Only the second deserves a line.
  const awardedTo = lastResult.awardedTo;
  const winner =
    awardedTo != null ? players.find((p) => p.id === awardedTo) : null;
  const showOutcome = awardedTo !== undefined;

  return (
    <View style={styles.container}>
      {showOutcome && (
        <Animated.View
          style={[
            styles.outcomeWrap,
            {
              opacity: outcomeIn,
              transform: [
                {
                  scale: outcomeIn.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1.6, 1],
                  }),
                },
              ],
            },
          ]}
          accessibilityRole="text"
        >
          <Text style={[styles.outcome, winner ? styles.won : styles.lost]}>
            {winner
              ? `🃏 ${winner.name} keeps the card!`
              : "🗑 Nobody gets the card"}
          </Text>
        </Animated.View>
      )}

      <RevealCard
        correct={lastResult.correct}
        song={lastResult.song}
        timedOut={lastResult.timedOut}
      />

      <SaveTrackButton trackId={lastResult.song.id} />

      <GuessVerdict who={guesser?.name} />

      <AllPlayerTimelines />
    </View>
  );
}

const useStyles = createThemedStyles((COLORS) =>
  StyleSheet.create({
    container: {
      alignItems: "center",
      gap: SPACE["2xl"],
      width: "100%",
    },
    outcomeWrap: {
      width: "100%",
      alignItems: "center",
    },
    outcome: {
      fontFamily: DISPLAY_FONT,
      fontSize: 34,
      letterSpacing: 2,
      textAlign: "center",
    },
    won: {
      color: COLORS.success,
    },
    lost: {
      color: COLORS.textSecondary,
    },
  }),
);
