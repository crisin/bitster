import { AllPlayerTimelines } from "@/components/game/AllPlayerTimelines";
import { CountdownPill } from "@/components/game/CountdownPill";
import { GuessForm, type GuessDraft } from "@/components/game/GuessForm";
import { NowPlaying } from "@/components/game/NowPlaying";
import { PlayedSongs } from "@/components/game/PlayedSongs";
import { Stage } from "@/components/game/Stage";
import { Timeline } from "@/components/game/Timeline";
import { TurnBanner } from "@/components/game/TurnBanner";
import { Button } from "@/components/ui/Button";
import { useGameStore } from "@/game/store";
import { useCurrentPlayer } from "@/hooks/useCurrentPlayer";
import { haptics } from "@/hooks/useHaptics";
import { dispatch } from "@/p2p/connection";
import { useStreamingStore } from "@/streaming/store";
import { createThemedStyles } from "@/theme/themedStyles";
import { FONT, SPACE } from "@/utils/constants";
import React, { useCallback, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

interface PlayingViewProps {
  selectedGap: number | null;
  onGapSelect: (position: number) => void;
  /** The bonus guess being typed — owned by the screen, sent with the placement */
  guessDraft: GuessDraft;
  onGuessDraftChange: (draft: GuessDraft) => void;
}

export function PlayingView({
  selectedGap,
  onGapSelect,
  guessDraft,
  onGuessDraftChange,
}: PlayingViewProps) {
  const styles = useStyles();
  const playedSongs = useGameStore((s) => s.playedSongs);
  const currentSongId = useGameStore((s) => s.currentSongId);
  const currentPlayerId = useGameStore((s) => s.currentPlayerId);
  const timelines = useGameStore((s) => s.timelines);
  const placeDeadline = useGameStore((s) => s.placeDeadline);
  const attackRules = useGameStore((s) => s.settings.rules.attacks);
  const playbackError = useStreamingStore((s) => s.playbackError);
  const { isMyTurn, currentPlayer, actsForCurrent, actingId, me } =
    useCurrentPlayer();

  // One attack per round is HOST law — this is just the local echo of it, so
  // the buttons grey out immediately instead of waiting for the refusal toast.
  // Keyed by song id: a new song (next round or reroll) re-arms the bar.
  const [attackedSongId, setAttackedSongId] = useState<string | null>(null);

  const sendAttack = useCallback(
    (type: "attack-pressure" | "attack-reroll") => {
      dispatch({ type });
      setAttackedSongId(currentSongId);
      haptics.medium();
    },
    [currentSongId],
  );

  // My own seat attacks, never a pass-and-play seat: local players share the
  // host's screen, where "sabotage the person holding the phone" is just odd.
  const canAttack =
    attackRules.enabled &&
    me != null &&
    me.id !== currentPlayerId &&
    me.tokens >= attackRules.cost &&
    attackedSongId !== currentSongId;
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 900;

  // The stage always shows the ACTIVE player's timeline — that's what
  // everyone needs to see to follow the round (and plan a bitster!)
  const stageTimeline = timelines[currentPlayerId ?? ""] ?? [];
  const stageTitle = isMyTurn
    ? "You're on stage"
    : actsForCurrent
      ? `${currentPlayer?.name ?? "???"} is on stage — this device!`
      : `${currentPlayer?.name ?? "???"} is on stage`;

  const stage = (
    <Stage title={stageTitle} hot={actsForCurrent}>
      {/* Blitz mode: the whole table watches the clock run down */}
      <CountdownPill
        deadline={placeDeadline}
        accessibilitySuffix="seconds left to place the song"
      />
      <NowPlaying error={playbackError} />
      <Timeline
        cards={stageTimeline}
        interactive={actsForCurrent}
        selectedGap={actsForCurrent ? selectedGap : null}
        onGapSelect={actsForCurrent ? onGapSelect : () => {}}
      />
      {!actsForCurrent && (
        <Text style={styles.watchHint}>
          Listen along — know where it belongs? Get ready to bitster!
        </Text>
      )}
      {canAttack && (
        <View style={styles.attackBar}>
          <Text style={styles.attackLabel}>
            ⚔️ Mess with {currentPlayer?.name ?? "them"}
          </Text>
          <View style={styles.attackButtons}>
            <Button
              title={`⏱ Pressure −${attackRules.cost}★`}
              onPress={() => sendAttack("attack-pressure")}
              variant="ghost"
              compact
              cooldownMs={1500}
              label={`Put a ${attackRules.pressureSeconds} second timer on the active player, costs ${attackRules.cost} star tokens`}
            />
            <Button
              title={`🎲 Force reroll −${attackRules.cost}★`}
              onPress={() => sendAttack("attack-reroll")}
              variant="ghost"
              compact
              cooldownMs={1500}
              label={`Throw the active player's song away for a new one, costs ${attackRules.cost} star tokens`}
            />
          </View>
        </View>
      )}
    </Stage>
  );

  // The reroll moved to the bottom bar — right under the guess inputs it
  // kept getting fat-fingered mid-typing
  const guessPanel = actsForCurrent && (
    <View style={styles.guessPanel}>
      <GuessForm
        key={`${currentSongId}-${actingId}`}
        draft={guessDraft}
        onDraftChange={onGuessDraftChange}
      />
    </View>
  );

  return (
    <View style={styles.container}>
      <TurnBanner />

      {actsForCurrent && isWide ? (
        <View style={styles.splitRow}>
          <View style={styles.splitLeft}>{guessPanel}</View>
          <View style={styles.splitRight}>{stage}</View>
        </View>
      ) : (
        <>
          {stage}
          {guessPanel}
        </>
      )}

      <AllPlayerTimelines />

      <PlayedSongs songs={playedSongs} />
    </View>
  );
}

const useStyles = createThemedStyles((COLORS) =>
  StyleSheet.create({
    container: {
      alignItems: "center",
      gap: SPACE.xl,
      width: "100%",
    },
    watchHint: {
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
      textAlign: "center",
      paddingHorizontal: SPACE.lg,
    },
    guessPanel: {
      width: "100%",
      gap: SPACE.lg,
    },
    attackBar: {
      alignItems: "center",
      gap: SPACE.xs,
    },
    attackLabel: {
      fontSize: FONT.size.xs,
      color: COLORS.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 1,
    },
    attackButtons: {
      flexDirection: "row",
      gap: SPACE.sm,
      flexWrap: "wrap",
      justifyContent: "center",
    },
    splitRow: {
      flexDirection: "row",
      gap: SPACE.xl,
      width: "100%",
      alignItems: "flex-start",
    },
    splitLeft: {
      width: 320,
      gap: SPACE.lg,
    },
    splitRight: {
      flex: 1,
      minWidth: 0,
    },
  }),
);
