import { useCurrentPlayer } from "@/hooks/useCurrentPlayer";
import { createThemedStyles } from "@/theme/themedStyles";
import { DISPLAY_FONT, FONT, RADIUS, SPACE } from "@/utils/constants";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, Text } from "react-native";

const NATIVE_DRIVER = Platform.OS !== "web";

/**
 * The unmissable "who is up" banner above the stage. Hot (accent, gently
 * pulsing) when THIS device drives the turn — which with pass-and-play can be
 * a local player, so the name is always spelled out instead of a bare "You".
 */
export function TurnBanner() {
  const styles = useStyles();
  const { isMyTurn, currentPlayer, actsForCurrent } = useCurrentPlayer();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!actsForCurrent) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: NATIVE_DRIVER,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [actsForCurrent, pulse]);

  const name = currentPlayer?.name ?? "???";
  const text = actsForCurrent
    ? isMyTurn
      ? `▶ YOUR TURN, ${name}`
      : `▶ ${name} — YOU'RE UP (this device)`
    : `${name} is up`;

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] });

  return (
    <Animated.View
      style={[
        styles.banner,
        actsForCurrent && styles.bannerHot,
        actsForCurrent && { transform: [{ scale }] },
      ]}
      accessibilityRole="text"
      accessibilityLabel={
        actsForCurrent ? `It is ${name}'s turn on this device` : `It is ${name}'s turn`
      }
    >
      <Text
        style={[styles.text, actsForCurrent && styles.textHot]}
        numberOfLines={1}
      >
        {text}
      </Text>
    </Animated.View>
  );
}

const useStyles = createThemedStyles((COLORS, theme) =>
  StyleSheet.create({
    banner: {
      width: "100%",
      alignItems: "center",
      paddingVertical: SPACE.sm,
      paddingHorizontal: SPACE.lg,
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bgCard,
    },
    bannerHot: {
      borderWidth: 2,
      borderColor: COLORS.accent,
      backgroundColor: COLORS.accentLight,
      shadowColor: COLORS.accent,
      shadowOpacity: theme.effects.glow ? 0.55 : 0.3,
      shadowRadius: theme.effects.glow ? 28 : 16,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    text: {
      fontFamily: DISPLAY_FONT,
      fontSize: FONT.size["2xl"],
      letterSpacing: 2,
      color: COLORS.textSecondary,
      textTransform: "uppercase",
    },
    textHot: {
      fontSize: FONT.size["3xl"],
      color: COLORS.accent,
    },
  }),
);
