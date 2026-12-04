import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from "react-native";
import { DISPLAY_FONT, FONT, RADIUS, SPACE } from "@/utils/constants";
import { createThemedStyles, useThemeColors } from "@/theme/themedStyles";
import type { Song } from "@/game/types";

const NATIVE_DRIVER = Platform.OS !== "web";

/**
 * Two card sizes instead of one fixed 240×380: the compact card kept cutting
 * off artist/meta once a badge showed up, and a desktop screen has room for a
 * properly big moment. Cover stays fixed per size so the text below always fits.
 */
const CARD_SIZES = {
  compact: { w: 260, h: 430, cover: 160, title: FONT.size.lg, year: 52 },
  wide: { w: 360, h: 560, cover: 248, title: FONT.size.xl, year: 68 },
} as const;

interface RevealCardProps {
  correct: boolean;
  song: Song;
  /** Blitz mode: the round ended because the placement timer ran out */
  timedOut?: boolean;
}

/** Popularity-based flavor badge — only the extremes get one */
function popularityBadge(popularity: number | undefined): string | null {
  if (popularity === undefined) return null;
  if (popularity <= 33) return "💎 DEEP CUT";
  if (popularity >= 75) return "🔥 BANGER";
  return null;
}

function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, "0")}`;
}

/**
 * The big moment: the mystery card flips over to reveal the song, then the
 * verdict slams down like a rubber stamp.
 */
export function RevealCard({ correct, song, timedOut }: RevealCardProps) {
  const styles = useStyles();
  const COLORS = useThemeColors();
  const { width: windowWidth } = useWindowDimensions();
  const size = windowWidth >= 900 ? CARD_SIZES.wide : CARD_SIZES.compact;
  const wide = size === CARD_SIZES.wide;
  const flip = useRef(new Animated.Value(0)).current;
  const stamp = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.delay(350),
      Animated.timing(flip, {
        toValue: 1,
        duration: 650,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: NATIVE_DRIVER,
      }),
      Animated.delay(150),
      Animated.spring(stamp, {
        toValue: 1,
        friction: 5,
        tension: 120,
        useNativeDriver: NATIVE_DRIVER,
      }),
    ]).start(() => {
      if (!correct) {
        Animated.sequence([
          Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: NATIVE_DRIVER }),
          Animated.timing(shake, { toValue: -1, duration: 60, useNativeDriver: NATIVE_DRIVER }),
          Animated.timing(shake, { toValue: 0.6, duration: 60, useNativeDriver: NATIVE_DRIVER }),
          Animated.timing(shake, { toValue: 0, duration: 60, useNativeDriver: NATIVE_DRIVER }),
        ]).start();
      }
    });
  }, [flip, stamp, shake, correct]);

  const color = correct ? COLORS.success : COLORS.error;
  const label = timedOut ? "TOO SLOW!" : correct ? "CORRECT!" : "WRONG!";
  const flavorBadge = popularityBadge(song.popularity);
  // On the big card the album gets its own line — one squeezed line was
  // exactly the "everything is cut off" complaint
  const metaParts = (
    wide
      ? [song.durationMs !== undefined ? formatDuration(song.durationMs) : null]
      : [
          song.albumName,
          song.durationMs !== undefined ? formatDuration(song.durationMs) : null,
        ]
  ).filter(Boolean);

  const frontRotate = flip.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "180deg"],
  });
  const backRotate = flip.interpolate({
    inputRange: [0, 1],
    outputRange: ["180deg", "360deg"],
  });
  const shakeX = shake.interpolate({
    inputRange: [-1, 1],
    outputRange: [-10, 10],
  });

  return (
    <Animated.View
      style={[
        styles.wrap,
        { width: size.w, height: size.h },
        { transform: [{ translateX: shakeX }] },
      ]}
      accessibilityRole="text"
      accessibilityLabel={`Result: ${label} ${song.name} by ${song.artist}, ${song.year}`}
    >
      {/* Mystery face */}
      <Animated.View
        style={[
          styles.face,
          styles.front,
          { transform: [{ perspective: 1200 }, { rotateY: frontRotate }] },
        ]}
      >
        <Text style={styles.mysteryMark}>?</Text>
        <Text style={styles.mysteryHint}>and the song was…</Text>
      </Animated.View>

      {/* Revealed face */}
      <Animated.View
        style={[
          styles.face,
          styles.back,
          { borderColor: color },
          { transform: [{ perspective: 1200 }, { rotateY: backRotate }] },
        ]}
      >
        {song.imageUrl != null ? (
          <Image
            source={{ uri: song.imageUrl }}
            style={[styles.cover, { width: size.cover, height: size.cover }]}
          />
        ) : (
          <View
            style={[
              styles.cover,
              styles.coverPlaceholder,
              { width: size.cover, height: size.cover },
            ]}
          >
            <Text style={styles.coverIcon}>♫</Text>
          </View>
        )}
        <Text style={[styles.title, { fontSize: size.title }]} numberOfLines={2}>
          {song.name}
          {song.explicit === true ? "  🅴" : ""}
        </Text>
        <Text style={styles.artist} numberOfLines={wide ? 2 : 1}>
          {song.artist}
        </Text>
        {wide && song.albumName != null && (
          <Text style={styles.meta} numberOfLines={1}>
            💿 {song.albumName}
          </Text>
        )}
        {metaParts.length > 0 && (
          <Text style={styles.meta} numberOfLines={1}>
            {metaParts.join(" · ")}
          </Text>
        )}
        {flavorBadge != null && (
          <View style={styles.flavorBadge}>
            <Text style={styles.flavorText}>{flavorBadge}</Text>
          </View>
        )}
        <Text style={[styles.year, { fontSize: size.year }]}>{song.year}</Text>

        <Animated.View
          style={[
            styles.stamp,
            { borderColor: color },
            {
              opacity: stamp,
              transform: [
                {
                  scale: stamp.interpolate({
                    inputRange: [0, 1],
                    outputRange: [2.2, 1],
                  }),
                },
                { rotate: correct ? "-7deg" : "6deg" },
              ],
            },
          ]}
        >
          <Text style={[styles.stampText, { color }]}>{label}</Text>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const useStyles = createThemedStyles((COLORS) => StyleSheet.create({
  wrap: {
    // Width/height come from CARD_SIZES at render time
    alignSelf: "center",
  },
  face: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    borderRadius: RADIUS.xl,
    borderWidth: 2,
    backgroundColor: COLORS.bgCard,
    backfaceVisibility: "hidden",
    padding: SPACE.xl,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  front: {
    borderColor: COLORS.warning,
    borderStyle: "dashed",
    justifyContent: "center",
    gap: SPACE.md,
  },
  back: {
    justifyContent: "flex-start",
  },
  mysteryMark: {
    fontFamily: DISPLAY_FONT,
    fontSize: 110,
    color: COLORS.warning,
  },
  mysteryHint: {
    color: COLORS.textSecondary,
    fontSize: FONT.size.base,
  },
  cover: {
    // Size comes from CARD_SIZES at render time
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.secondary,
    marginBottom: SPACE.lg,
  },
  coverPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  coverIcon: {
    fontSize: 48,
    color: COLORS.textSecondary,
  },
  title: {
    fontWeight: FONT.weight.semibold,
    color: COLORS.textPrimary,
    textAlign: "center",
  },
  artist: {
    fontSize: FONT.size.base,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginTop: 2,
  },
  meta: {
    fontSize: FONT.size.xs,
    color: COLORS.textSecondary,
    opacity: 0.7,
    textAlign: "center",
    marginTop: 2,
  },
  flavorBadge: {
    marginTop: SPACE.sm,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.warning,
    backgroundColor: COLORS.warningLight,
    paddingHorizontal: SPACE.md,
    paddingVertical: 2,
  },
  flavorText: {
    fontSize: FONT.size.xs,
    fontWeight: FONT.weight.bold,
    color: COLORS.warning,
    letterSpacing: 1,
  },
  year: {
    fontFamily: DISPLAY_FONT,
    color: COLORS.yearText,
    letterSpacing: 2,
    marginTop: "auto",
  },
  stamp: {
    position: "absolute",
    top: "38%",
    alignSelf: "center",
    borderWidth: 3,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.xs,
    backgroundColor: "rgba(10, 14, 24, 0.82)",
  },
  stampText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 40,
    letterSpacing: 3,
  },
}));
