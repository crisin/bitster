import { useGameStore } from "@/game/store";
import { guessReward, guessSongCorrect } from "@/game/logic";
import { createThemedStyles } from "@/theme/themedStyles";
import { FONT, RADIUS, SPACE } from "@/utils/constants";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

/** 225 → "3:45" — lengths are read as track times, not raw seconds */
export function formatLength(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

interface GuessVerdictProps {
  /**
   * "pending": the window — reward not paid yet, phrased as a promise.
   * "settled": the reveal — the tokens just landed.
   */
  stage: "pending" | "settled";
  /** Prefix, e.g. the guesser's name on the reveal (everyone sees it there) */
  who?: string;
}

/**
 * The guess verdict banner, shared by the bitster window and the reveal.
 * One component so the reward ALWAYS comes from the live game rules —
 * the old inline banner still assumed "title AND artist", which lies under
 * every other difficulty setting.
 */
export function GuessVerdict({ stage, who }: GuessVerdictProps) {
  const styles = useStyles();
  const guessResult = useGameStore((s) => s.guessResult);
  const rules = useGameStore((s) => s.settings.rules.guess);
  if (!guessResult) return null;

  const songHit = guessSongCorrect(guessResult, rules);
  const reward = guessReward(guessResult, rules);

  const parts = [
    guessResult.titleCorrect ? "✓ Title" : "✗ Title",
    guessResult.artistCorrect ? "✓ Artist" : "✗ Artist",
  ];
  if (guessResult.yearCorrect !== null) {
    parts.push(guessResult.yearCorrect ? "✓ Year" : "✗ Year");
  }
  if (guessResult.lengthCorrect != null) {
    parts.push(guessResult.lengthCorrect ? "✓ Length" : "✗ Length");
  }
  if (guessResult.albumCorrect != null) {
    parts.push(guessResult.albumCorrect ? "✓ Album" : "✗ Album");
  }
  const stars =
    reward > 0
      ? stage === "pending"
        ? `  +${reward}★ at reveal`
        : `  +${reward}★`
      : "";

  // The typed text arrives with the reveal broadcast (newer hosts). When it's
  // there, show WHAT was guessed, not just the verdict marks.
  const entries: { label: string; text: string; hit: boolean }[] = [];
  if (guessResult.title !== undefined && guessResult.title !== "") {
    entries.push({
      label: "Title",
      text: `“${guessResult.title}”`,
      hit: guessResult.titleCorrect,
    });
  }
  if (guessResult.artist !== undefined && guessResult.artist !== "") {
    entries.push({
      label: "Artist",
      text: `“${guessResult.artist}”`,
      hit: guessResult.artistCorrect,
    });
  }
  if (guessResult.year != null && guessResult.yearCorrect !== null) {
    entries.push({
      label: "Year",
      text: `${guessResult.year}`,
      hit: guessResult.yearCorrect,
    });
  }
  if (guessResult.lengthSec != null && guessResult.lengthCorrect != null) {
    entries.push({
      label: "Length",
      text: formatLength(guessResult.lengthSec),
      hit: guessResult.lengthCorrect,
    });
  }
  if (
    guessResult.album !== undefined &&
    guessResult.album !== "" &&
    guessResult.albumCorrect != null
  ) {
    entries.push({
      label: "Album",
      text: `“${guessResult.album}”`,
      hit: guessResult.albumCorrect,
    });
  }

  return (
    <View
      style={[
        styles.banner,
        songHit || reward > 0 ? styles.success : styles.partial,
      ]}
      accessibilityRole="alert"
    >
      {entries.length > 0 ? (
        <>
          <Text style={styles.text}>
            {who ? `${who}'s guess` : "Your guess"}
            {stars}
          </Text>
          {entries.map((e) => (
            <View key={e.label} style={styles.entryRow}>
              <Text style={[styles.entryMark, e.hit ? styles.hit : styles.miss]}>
                {e.hit ? "✓" : "✗"}
              </Text>
              <Text style={styles.entryLabel}>{e.label}</Text>
              <Text style={styles.entryText} numberOfLines={1}>
                {e.text}
              </Text>
            </View>
          ))}
        </>
      ) : (
        <Text style={styles.text}>
          {who ? `${who}: ` : ""}
          {parts.join("  ")}
          {stars}
        </Text>
      )}
    </View>
  );
}

const useStyles = createThemedStyles((COLORS) =>
  StyleSheet.create({
    banner: {
      paddingVertical: SPACE.sm,
      paddingHorizontal: SPACE.md,
      borderRadius: RADIUS.md,
      borderWidth: 1,
    },
    success: {
      borderColor: COLORS.success,
      backgroundColor: COLORS.successLight,
    },
    partial: {
      borderColor: COLORS.border,
      backgroundColor: COLORS.bgCard,
    },
    text: {
      fontSize: FONT.size.sm,
      fontWeight: FONT.weight.semibold,
      color: COLORS.textPrimary,
      textAlign: "center",
      letterSpacing: 0.5,
    },
    entryRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.sm,
      marginTop: SPACE.xs,
    },
    entryMark: {
      fontSize: FONT.size.sm,
      fontWeight: FONT.weight.bold,
      width: 16,
      textAlign: "center",
    },
    hit: {
      color: COLORS.success,
    },
    miss: {
      color: COLORS.error,
    },
    entryLabel: {
      fontSize: FONT.size.xs,
      color: COLORS.textSecondary,
      width: 42,
    },
    entryText: {
      flexShrink: 1,
      fontSize: FONT.size.sm,
      color: COLORS.textPrimary,
      fontStyle: "italic",
    },
  }),
);
