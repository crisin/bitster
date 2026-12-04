import React, { useRef } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import { Input } from "@/components/ui/Input";
import { useGameStore } from "@/game/store";
import type { GuessRules } from "@/game/types";
import { FONT, SPACE, LABEL_STYLE } from "@/utils/constants";
import { createThemedStyles } from "@/theme/themedStyles";

/** What the active player has typed so far — sent along with the placement */
export interface GuessDraft {
  title: string;
  artist: string;
  year: string;
}

export const EMPTY_GUESS_DRAFT: GuessDraft = { title: "", artist: "", year: "" };

/** "1987"-style input → number, anything else → undefined (no year guess) */
export function parseYearGuess(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!/^\d{4}$/.test(trimmed)) return undefined;
  return Number.parseInt(trimmed, 10);
}

/** True when the draft contains anything worth sending to the host */
export function guessDraftHasContent(draft: GuessDraft): boolean {
  return (
    draft.title.trim().length > 0 ||
    draft.artist.trim().length > 0 ||
    parseYearGuess(draft.year) !== undefined
  );
}

interface GuessFormProps {
  draft: GuessDraft;
  onDraftChange: (draft: GuessDraft) => void;
}

/** Spells out what THIS game pays for — the difficulty is a per-game rule */
function describeGuess(rules: GuessRules): string {
  const song = {
    either: "Title or artist right",
    title: "Title right",
    artist: "Artist right",
    both: "Title + artist right",
  }[rules.require];
  if (!rules.yearBonus) return `${song} = +1★`;
  const year =
    rules.yearTolerance > 0
      ? `year within ${rules.yearTolerance}`
      : "exact year";
  return `${song} = +1★ · ${year} = +1★ extra`;
}

/**
 * The bonus-guess inputs. No submit button on purpose: whatever is typed here
 * is locked in automatically the moment the song is placed — one less tap, and
 * the one-guess-per-song rule holds by construction.
 */
export function GuessForm({ draft, onDraftChange }: GuessFormProps) {
  const styles = useStyles();
  const rules = useGameStore((s) => s.settings.rules.guess);
  const artistRef = useRef<TextInput>(null);
  const yearRef = useRef<TextInput>(null);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Guess for bonus tokens</Text>
      <Input
        placeholder="Song title"
        label="Guess song title"
        value={draft.title}
        onChangeText={(title) => onDraftChange({ ...draft, title })}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        onSubmitEditing={() => artistRef.current?.focus()}
      />
      <Input
        ref={artistRef}
        placeholder="Artist"
        label="Guess artist name"
        value={draft.artist}
        onChangeText={(artist) => onDraftChange({ ...draft, artist })}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        onSubmitEditing={() => yearRef.current?.focus()}
      />
      {rules.yearBonus && (
        <Input
          ref={yearRef}
          placeholder={
            rules.yearTolerance > 0
              ? `Year ±${rules.yearTolerance} (+1★)`
              : "Exact year (+1★)"
          }
          label="Guess the exact release year for an extra token"
          value={draft.year}
          onChangeText={(year) => onDraftChange({ ...draft, year })}
          keyboardType="number-pad"
          maxLength={4}
          returnKeyType="done"
        />
      )}
      <Text style={styles.hint}>
        {describeGuess(rules)} · locks in when you place the song
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((COLORS) => StyleSheet.create({
  container: {
    width: "100%",
    gap: SPACE.sm,
  },
  label: {
    ...LABEL_STYLE,
    color: COLORS.textSecondary,
  },
  hint: {
    fontSize: FONT.size.xs,
    color: COLORS.textSecondary,
    opacity: 0.7,
  },
}));
