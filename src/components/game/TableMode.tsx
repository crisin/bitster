import { birbFor } from "@/birb/avatar";
import { Birb } from "@/components/birb/Birb";
import { CountdownPill } from "@/components/game/CountdownPill";
import { GuessForm, type GuessDraft } from "@/components/game/GuessForm";
import { GuessVerdict } from "@/components/game/GuessVerdict";
import { MiniTimeline, type MiniSong } from "@/components/game/MiniTimeline";
import { NowPlaying } from "@/components/game/NowPlaying";
import { PlayedSongs } from "@/components/game/PlayedSongs";
import { RevealCard } from "@/components/game/RevealCard";
import { Stage } from "@/components/game/Stage";
import { Timeline } from "@/components/game/Timeline";
import { TurnBanner } from "@/components/game/TurnBanner";
import { Button } from "@/components/ui/Button";
import { useGameStore } from "@/game/store";
import type { GameState } from "@/game/types";
import { haptics } from "@/hooks/useHaptics";
import { dispatch } from "@/p2p/connection";
import { useP2PStore } from "@/p2p/store";
import { useStreamingStore } from "@/streaming/store";
import { createThemedStyles } from "@/theme/themedStyles";
import {
  DISPLAY_FONT,
  FONT,
  LABEL_STYLE,
  RADIUS,
  SPACE,
} from "@/utils/constants";
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

/**
 * Table mode — the pass-and-play splitscreen. When two or more players share
 * the host device, the single first-person view stops making sense: whose
 * turn, whose buzz, whose buttons? Instead, every player ON THIS DEVICE gets
 * their own zone with just their essentials (birb, ★, score, mini timeline)
 * and the ONE action that matters for them in the current phase:
 *
 *   playing        → active zone: full timeline + "Place Here" (+ guess,
 *                    collapsed); everyone else: the ⚔️ sabotage buttons
 *   bitster-window → active zone: the placed card (year masked) + "Reveal";
 *                    everyone else: bitster!/pass; the buzzer's zone turns
 *                    into their counter-move timeline
 *   reveal         → the card drops center stage, active zone gets "Next"
 *
 * Online peers keep the classic view on their own devices — this is purely a
 * host-device layout. Every action still goes through the host's authority
 * via dispatch(action, { as: zonePlayer.id }).
 */

/** What the broadcast carries per player — the wire shape, not the host's full Player */
type ZonePlayer = GameState["players"][number];

interface TableModeViewProps {
  selectedGap: number | null;
  onGapSelect: (position: number) => void;
  guessDraft: GuessDraft;
  onGuessDraftChange: (draft: GuessDraft) => void;
  onConfirmPlacement: () => void;
  onSkipSong: () => void;
  canReroll: boolean;
  skipCost: number;
  buzzGap: number | null;
  onBuzzGapSelect: (position: number) => void;
  onConfirmBuzzPlacement: () => void;
  onReveal: () => void;
  onNextRound: () => void;
  nextPlayerName: string | null;
  /** The post-phase-switch double-tap guard from the game screen */
  actionsEnabled: boolean;
}

export function TableModeView({
  selectedGap,
  onGapSelect,
  guessDraft,
  onGuessDraftChange,
  onConfirmPlacement,
  onSkipSong,
  canReroll,
  skipCost,
  buzzGap,
  onBuzzGapSelect,
  onConfirmBuzzPlacement,
  onReveal,
  onNextRound,
  nextPlayerName,
  actionsEnabled,
}: TableModeViewProps) {
  const styles = useStyles();
  const phase = useGameStore((s) => s.phase);
  const players = useGameStore((s) => s.players);
  const currentPlayerId = useGameStore((s) => s.currentPlayerId);
  const currentSongId = useGameStore((s) => s.currentSongId);
  const timelines = useGameStore((s) => s.timelines);
  const failedTimelines = useGameStore((s) => s.failedTimelines);
  const placeDeadline = useGameStore((s) => s.placeDeadline);
  const buzzDeadline = useGameStore((s) => s.buzzDeadline);
  const buzzerId = useGameStore((s) => s.buzzerId);
  const passedIds = useGameStore((s) => s.passedIds);
  const settings = useGameStore((s) => s.settings);
  const winScore = useGameStore((s) => s.settings.winScore);
  const lastResult = useGameStore((s) => s.lastResult);
  const playedSongs = useGameStore((s) => s.playedSongs);
  const playbackError = useStreamingStore((s) => s.playbackError);
  const myPeerId = useP2PStore((s) => s.myPeerId);

  const { width: windowWidth } = useWindowDimensions();
  const wide = windowWidth >= 700;

  // The table: every player whose hands are on THIS device, in seat order
  const zones = players.filter((p) => p.id === myPeerId || p.isLocal);
  const zoneCount = zones.length;
  const activeOnDevice = zones.some((z) => z.id === currentPlayerId);
  const currentPlayer = players.find((p) => p.id === currentPlayerId);
  const buzzer = players.find((p) => p.id === buzzerId);
  const buzzerOnDevice =
    buzzer != null && (buzzer.id === myPeerId || buzzer.isLocal);
  const buzzEnabled = settings.rules?.buzz?.enabled ?? true;
  const attackRules = settings.rules.attacks;

  // Local echo of the host's one-attack-per-round law, per SEAT: the buttons
  // grey out immediately instead of waiting for the refusal toast. Keyed by
  // song id so a new song (next round or reroll) re-arms every zone.
  const [attacks, setAttacks] = useState<Record<string, string>>({});
  const sendAttack = useCallback(
    (type: "attack-pressure" | "attack-reroll", playerId: string) => {
      dispatch({ type }, { as: playerId });
      setAttacks((prev) =>
        currentSongId ? { ...prev, [playerId]: currentSongId } : prev,
      );
      haptics.medium();
    },
    [currentSongId],
  );

  // The guess form is bulky — folded away until the active player wants it
  const [guessOpen, setGuessOpen] = useState(false);
  useEffect(() => {
    setGuessOpen(false);
  }, [currentSongId, currentPlayerId]);

  const handleBuzz = useCallback((playerId: string) => {
    dispatch({ type: "bitster-buzz" }, { as: playerId });
    haptics.medium();
  }, []);

  const handlePass = useCallback((playerId: string) => {
    dispatch({ type: "bitster-pass" }, { as: playerId });
    haptics.tap();
  }, []);

  const activeTimeline = timelines[currentPlayerId ?? ""] ?? [];
  // The buzzer corrects the active player's timeline with the disputed card
  // taken out — its old index doubles as the forbidden gap (see game.tsx)
  const challengeTimeline = activeTimeline.filter(
    (s) => s.id !== currentSongId,
  );
  const disputedIndex = activeTimeline.findIndex(
    (s) => s.id === currentSongId,
  );
  const disputedGap = disputedIndex === -1 ? null : disputedIndex;

  const zoneWidth = (p: ZonePlayer): object => {
    if (!wide) return styles.zoneFull;
    if (zoneCount <= 4) return styles.zoneHalf;
    // Big table: the hot seat gets the full row, the rest pack in tight
    return p.id === currentPlayerId ? styles.zoneFull : styles.zoneThird;
  };

  const renderZoneMain = (p: ZonePlayer): React.ReactNode => {
    const isActive = p.id === currentPlayerId;

    if (phase === "playing") {
      if (isActive) {
        return (
          <View style={styles.zoneBody}>
            <CountdownPill
              deadline={placeDeadline}
              accessibilitySuffix="seconds left to place the song"
            />
            <NowPlaying error={playbackError} />
            <Timeline
              cards={activeTimeline}
              interactive
              selectedGap={selectedGap}
              onGapSelect={onGapSelect}
            />
            <Button
              title={guessOpen ? "🎤 Hide guess" : "🎤 Bonus guess ★"}
              onPress={() => setGuessOpen((v) => !v)}
              variant="ghost"
              compact
              label={
                guessOpen
                  ? "Hide the bonus guess form"
                  : "Open the bonus guess form"
              }
            />
            {guessOpen && (
              <GuessForm
                key={`${currentSongId}-${p.id}`}
                draft={guessDraft}
                onDraftChange={onGuessDraftChange}
              />
            )}
            <View style={styles.actionRow}>
              {canReroll && (
                <Button
                  title={skipCost === 0 ? "🎲 Reroll" : `🎲 Reroll −${skipCost}★`}
                  onPress={onSkipSong}
                  variant="ghost"
                  compact
                  cooldownMs={2000}
                  disabled={!actionsEnabled}
                  label={
                    skipCost === 0
                      ? "Reroll this song, free in this mode"
                      : `Reroll this song, costs ${skipCost} star tokens`
                  }
                />
              )}
              {selectedGap !== null && (
                <Button
                  title="Place Here"
                  big
                  onPress={onConfirmPlacement}
                  cooldownMs={1500}
                  disabled={!actionsEnabled}
                  style={styles.flex1}
                  label="Confirm song placement"
                />
              )}
            </View>
          </View>
        );
      }
      // Spectator seat: the sabotage console
      const attacked = attacks[p.id] === currentSongId;
      const canAttack =
        attackRules.enabled && p.tokens >= attackRules.cost && !attacked;
      return (
        <View style={styles.zoneBody}>
          {canAttack ? (
            <View style={styles.attackRow}>
              <Button
                title={`⏱ −${attackRules.cost}★`}
                onPress={() => sendAttack("attack-pressure", p.id)}
                variant="ghost"
                compact
                cooldownMs={1500}
                label={`${p.name}: put a ${attackRules.pressureSeconds} second timer on ${currentPlayer?.name ?? "the active player"}, costs ${attackRules.cost} star tokens`}
              />
              <Button
                title={`🎲 −${attackRules.cost}★`}
                onPress={() => sendAttack("attack-reroll", p.id)}
                variant="ghost"
                compact
                cooldownMs={1500}
                label={`${p.name}: force ${currentPlayer?.name ?? "the active player"} to reroll the song, costs ${attackRules.cost} star tokens`}
              />
            </View>
          ) : (
            <Text style={styles.zoneHint}>
              {attackRules.enabled && attacked
                ? "⚔️ sabotage spent"
                : "👀 listening…"}
            </Text>
          )}
        </View>
      );
    }

    if (phase === "bitster-window") {
      if (p.id === buzzerId) {
        // Counter-move happens right here in the buzzer's own zone
        return (
          <View style={styles.zoneBody}>
            <CountdownPill
              deadline={buzzDeadline}
              accessibilitySuffix="seconds left to place"
            />
            <Text style={styles.zoneHint}>
              The ? slot is where {currentPlayer?.name ?? "they"} put it — tap
              where it REALLY belongs!
            </Text>
            <Timeline
              cards={challengeTimeline}
              interactive
              selectedGap={buzzGap}
              onGapSelect={onBuzzGapSelect}
              disputedGap={disputedGap}
            />
            {buzzGap !== null && (
              <Button
                title="Place Here"
                big
                onPress={onConfirmBuzzPlacement}
                cooldownMs={1500}
                disabled={!actionsEnabled}
                label="Confirm buzz placement"
              />
            )}
          </View>
        );
      }
      if (isActive) {
        return (
          <View style={styles.zoneBody}>
            <Timeline
              cards={activeTimeline}
              interactive={false}
              selectedGap={null}
              onGapSelect={() => {}}
              hiddenYearSongId={currentSongId}
            />
            {buzzerId == null ? (
              <Button
                title="Reveal →"
                big
                onPress={onReveal}
                cooldownMs={1500}
                disabled={!actionsEnabled}
                label="Reveal the song year"
              />
            ) : (
              <Text style={styles.zoneHintHot}>
                😱 {buzzer?.name ?? "someone"} is challenging!
              </Text>
            )}
          </View>
        );
      }
      // Potential challenger seat
      if (buzzerId != null) {
        return (
          <Text style={styles.zoneHint}>
            ⚡ {buzzer?.name ?? "someone"} buzzed first
          </Text>
        );
      }
      if (!buzzEnabled) return null;
      if (passedIds.includes(p.id)) {
        return <Text style={styles.zoneHint}>✋ no bitster</Text>;
      }
      return (
        <View style={styles.buzzRow}>
          <Button
            title="bitster! 1★"
            onPress={() => handleBuzz(p.id)}
            variant="warning"
            compact
            disabled={p.tokens <= 0}
            label={`${p.name} buzzes bitster, costs one star`}
          />
          <Button
            title="✋ pass"
            onPress={() => handlePass(p.id)}
            variant="ghost"
            compact
            cooldownMs={1000}
            label={`${p.name} passes`}
          />
        </View>
      );
    }

    if (phase === "reveal" && isActive) {
      return (
        <Button
          title={
            nextPlayerName ? `Next Round → ${nextPlayerName}` : "Next Round →"
          }
          big
          onPress={onNextRound}
          cooldownMs={1500}
          disabled={!actionsEnabled}
          label={
            nextPlayerName
              ? `Start next round — ${nextPlayerName} is up`
              : "Start next round"
          }
        />
      );
    }

    return null;
  };

  const renderZone = (p: ZonePlayer) => {
    const isActive = p.id === currentPlayerId;
    const isBuzzing = p.id === buzzerId;
    const songs: MiniSong[] = [
      ...(timelines[p.id] ?? []).map((s) => ({ ...s, failed: false })),
      ...(failedTimelines[p.id] ?? []).map((s) => ({ ...s, failed: true })),
    ].sort((a, b) => a.year - b.year);
    // The hot seat shows its full timeline in the body — the mini rail would
    // just repeat it one line down
    const showMini = !(
      (phase === "playing" || phase === "bitster-window") &&
      isActive
    );

    return (
      <View
        key={p.id}
        style={[
          styles.zone,
          zoneWidth(p),
          isActive && styles.zoneActive,
          isBuzzing && styles.zoneBuzzing,
        ]}
      >
        <View style={styles.zoneHeader}>
          <View style={styles.zoneLeft}>
            {isActive && <Text style={styles.turnDot}>▶</Text>}
            <Birb avatar={birbFor(p.id)} size={28} animate={false} />
            <Text
              style={[styles.zoneName, isActive && styles.zoneNameActive]}
              numberOfLines={1}
            >
              {p.name}
            </Text>
          </View>
          <View style={styles.zoneRight}>
            <Text
              style={[styles.tokens, p.tokens === 0 && styles.tokensEmpty]}
              accessibilityLabel={`${p.tokens} bitster tokens`}
            >
              ★×{p.tokens}
            </Text>
            <Text style={styles.score}>
              {p.score}
              <Text style={styles.scoreMax}>/{winScore}</Text>
            </Text>
          </View>
        </View>
        {showMini && (
          <MiniTimeline
            songs={songs}
            hiddenYearSongId={
              phase === "bitster-window" && isActive ? currentSongId : undefined
            }
          />
        )}
        {renderZoneMain(p)}
      </View>
    );
  };

  // Center stage: whatever the whole table needs to see that no single zone
  // owns — a remote player's turn, a remote buzzer, the reveal moment.
  const guesser = players.find((p) => p.id === currentPlayerId);
  const centerStage = (() => {
    if (phase === "reveal") {
      if (!lastResult) return null;
      const awardedTo = lastResult.awardedTo;
      const winner =
        awardedTo != null ? players.find((p) => p.id === awardedTo) : null;
      return (
        <View style={styles.centerStage}>
          {awardedTo !== undefined && (
            <Text style={[styles.outcome, winner ? styles.won : styles.lost]}>
              {winner
                ? `🃏 ${winner.name} keeps the card!`
                : "🗑 Nobody gets the card"}
            </Text>
          )}
          <RevealCard
            correct={lastResult.correct}
            song={lastResult.song}
            timedOut={lastResult.timedOut}
          />
          <GuessVerdict who={guesser?.name} />
          {!activeOnDevice && (
            <Button
              title={
                nextPlayerName
                  ? `Next Round → ${nextPlayerName}`
                  : "Next Round →"
              }
              big
              onPress={onNextRound}
              cooldownMs={1500}
              disabled={!actionsEnabled}
              label="Start next round"
            />
          )}
        </View>
      );
    }
    if (phase === "playing" && !activeOnDevice) {
      return (
        <Stage title={`${currentPlayer?.name ?? "???"} is on stage`}>
          <CountdownPill
            deadline={placeDeadline}
            accessibilitySuffix="seconds left to place the song"
          />
          <NowPlaying error={playbackError} />
          <Timeline
            cards={activeTimeline}
            interactive={false}
            selectedGap={null}
            onGapSelect={() => {}}
          />
        </Stage>
      );
    }
    if (phase === "bitster-window") {
      if (buzzerId != null && !buzzerOnDevice) {
        return (
          <Stage title={`${buzzer?.name ?? "???"}'s counter-move`} hot>
            <CountdownPill
              deadline={buzzDeadline}
              accessibilitySuffix="seconds left to place"
            />
            <Text style={styles.zoneHint}>
              {buzzer?.name ?? "They"} buzzed from their own device — hang
              tight!
            </Text>
          </Stage>
        );
      }
      if (!activeOnDevice && buzzerId == null) {
        return (
          <Stage title={`${currentPlayer?.name ?? "???"} placed the card`}>
            <NowPlaying error={playbackError} />
            <Timeline
              cards={activeTimeline}
              interactive={false}
              selectedGap={null}
              onGapSelect={() => {}}
              hiddenYearSongId={currentSongId}
            />
          </Stage>
        );
      }
    }
    return null;
  })();

  // Online peers playing from their own devices — kept visible but compact,
  // the table's zones are for the people actually AT the table
  const remotePlayers = players.filter(
    (p) => p.id !== myPeerId && !p.isLocal,
  );

  return (
    <View style={styles.container}>
      <TurnBanner />
      {centerStage}

      <View style={styles.grid}>{zones.map(renderZone)}</View>

      {remotePlayers.length > 0 && (
        <View style={styles.remoteSection}>
          <Text style={styles.sectionTitle}>Playing remotely</Text>
          {remotePlayers.map((p) => {
            const songs: MiniSong[] = [
              ...(timelines[p.id] ?? []).map((s) => ({ ...s, failed: false })),
              ...(failedTimelines[p.id] ?? []).map((s) => ({
                ...s,
                failed: true,
              })),
            ].sort((a, b) => a.year - b.year);
            return (
              <View key={p.id} style={styles.remoteRail}>
                <View style={styles.zoneHeader}>
                  <View style={styles.zoneLeft}>
                    {p.id === currentPlayerId && (
                      <Text style={styles.turnDot}>▶</Text>
                    )}
                    <Birb avatar={birbFor(p.id)} size={20} animate={false} />
                    <Text style={styles.remoteName} numberOfLines={1}>
                      {p.name}
                      {!p.connected ? " · reconnecting" : ""}
                    </Text>
                  </View>
                  <View style={styles.zoneRight}>
                    <Text
                      style={[
                        styles.tokens,
                        p.tokens === 0 && styles.tokensEmpty,
                      ]}
                    >
                      ★×{p.tokens}
                    </Text>
                    <Text style={styles.score}>
                      {p.score}
                      <Text style={styles.scoreMax}>/{winScore}</Text>
                    </Text>
                  </View>
                </View>
                <MiniTimeline
                  songs={songs}
                  hiddenYearSongId={
                    phase === "bitster-window" && p.id === currentPlayerId
                      ? currentSongId
                      : undefined
                  }
                />
              </View>
            );
          })}
        </View>
      )}

      <PlayedSongs songs={playedSongs} />
    </View>
  );
}

const useStyles = createThemedStyles((COLORS, theme) =>
  StyleSheet.create({
    container: {
      width: "100%",
      gap: SPACE.xl,
      alignItems: "center",
    },
    grid: {
      width: "100%",
      flexDirection: "row",
      flexWrap: "wrap",
      gap: SPACE.md,
      justifyContent: "center",
    },
    zone: {
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bgCard,
      padding: SPACE.md,
      gap: SPACE.sm,
    },
    zoneFull: {
      width: "100%",
    },
    zoneHalf: {
      flexGrow: 1,
      flexBasis: "45%",
      minWidth: 0,
    },
    zoneThird: {
      flexGrow: 1,
      flexBasis: "28%",
      minWidth: 0,
    },
    zoneActive: {
      borderWidth: 2,
      borderColor: COLORS.accent,
      backgroundColor: COLORS.bgElevated,
      shadowColor: COLORS.accent,
      shadowOpacity: theme.effects.glow ? 0.5 : 0.25,
      shadowRadius: theme.effects.glow ? 28 : 18,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    zoneBuzzing: {
      borderWidth: 2,
      borderColor: COLORS.warning,
      shadowColor: COLORS.warning,
      shadowOpacity: 0.4,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    zoneHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: SPACE.sm,
    },
    zoneLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.sm,
      flexShrink: 1,
    },
    zoneRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.md,
    },
    turnDot: {
      color: COLORS.accent,
      fontSize: FONT.size.sm,
    },
    zoneName: {
      fontSize: FONT.size.lg,
      fontWeight: FONT.weight.bold,
      color: COLORS.textPrimary,
      flexShrink: 1,
    },
    zoneNameActive: {
      color: COLORS.accent,
    },
    zoneBody: {
      width: "100%",
      gap: SPACE.sm,
      alignItems: "center",
    },
    zoneHint: {
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
      textAlign: "center",
    },
    zoneHintHot: {
      fontSize: FONT.size.base,
      color: COLORS.warning,
      fontWeight: FONT.weight.bold,
      textAlign: "center",
    },
    actionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: SPACE.md,
      width: "100%",
    },
    attackRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: SPACE.sm,
    },
    buzzRow: {
      flexDirection: "row",
      justifyContent: "center",
      gap: SPACE.sm,
    },
    tokens: {
      fontSize: FONT.size.sm,
      fontWeight: FONT.weight.bold,
      color: COLORS.warning,
      letterSpacing: 1,
    },
    tokensEmpty: {
      opacity: 0.4,
    },
    score: {
      fontFamily: DISPLAY_FONT,
      fontSize: FONT.size.xl,
      color: COLORS.textPrimary,
      letterSpacing: 1,
    },
    scoreMax: {
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
    },
    centerStage: {
      width: "100%",
      alignItems: "center",
      gap: SPACE.lg,
    },
    outcome: {
      fontFamily: DISPLAY_FONT,
      fontSize: 30,
      letterSpacing: 2,
      textAlign: "center",
    },
    won: {
      color: COLORS.success,
    },
    lost: {
      color: COLORS.textSecondary,
    },
    remoteSection: {
      width: "100%",
      gap: SPACE.sm,
    },
    sectionTitle: {
      ...LABEL_STYLE,
      color: COLORS.textSecondary,
      marginBottom: SPACE.xs,
    },
    remoteRail: {
      width: "100%",
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bgCard,
      paddingVertical: SPACE.sm,
      paddingHorizontal: SPACE.md,
      gap: SPACE.xs,
    },
    remoteName: {
      fontSize: FONT.size.sm,
      fontWeight: FONT.weight.semibold,
      color: COLORS.textPrimary,
      flexShrink: 1,
    },
    flex1: {
      flex: 1,
    },
  }),
);
