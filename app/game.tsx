import {
  EMPTY_GUESS_DRAFT,
  guessDraftHasContent,
  parseLengthGuess,
  parseYearGuess,
  type GuessDraft,
} from "@/components/game/GuessForm";
import { CompanionBirb } from "@/components/birb/CompanionBirb";
import { TimerFlash } from "@/components/game/TimerFlash";
import { BitsterWindowView } from "@/components/game/phases/BitsterWindowView";
import { FinishedView } from "@/components/game/phases/FinishedView";
import { LobbyView } from "@/components/game/phases/LobbyView";
import { PlayingView } from "@/components/game/phases/PlayingView";
import { RevealView } from "@/components/game/phases/RevealView";
import { TableModeView } from "@/components/game/TableMode";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { StatusDot } from "@/components/ui/StatusDot";
import { useGameStore } from "@/game/store";
import { useConnectionStatus } from "@/hooks/useConnectionStatus";
import { useCurrentPlayer } from "@/hooks/useCurrentPlayer";
import { haptics } from "@/hooks/useHaptics";
import { dispatch, leave, resume } from "@/p2p/connection";
import { useP2PStore } from "@/p2p/store";
import { useStreamingStore } from "@/streaming/store";
import { createThemedStyles } from "@/theme/themedStyles";
import { FONT, LAYOUT, RADIUS, SPACE } from "@/utils/constants";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function GameScreen() {
  const styles = useStyles();
  const params = useLocalSearchParams<{
    code: string;
    host: string;
    name: string;
  }>();

  const phase = useGameStore((s) => s.phase);
  const players = useGameStore((s) => s.players);
  const currentPlayerId = useGameStore((s) => s.currentPlayerId);
  const skipRules = useGameStore((s) => s.settings.rules.skip);
  const lastResult = useGameStore((s) => s.lastResult);
  const buzzerId = useGameStore((s) => s.buzzerId);
  const currentSongId = useGameStore((s) => s.currentSongId);
  const placeDeadline = useGameStore((s) => s.placeDeadline);
  const buzzDeadline = useGameStore((s) => s.buzzDeadline);
  const playlistName = useGameStore((s) => s.playlistName);
  const streamingAuthStatus = useStreamingStore((s) => s.authStatus);
  const connectionStatus = useConnectionStatus();
  const connectionError = useP2PStore((s) => s.lastError);
  const errorTerminal = useP2PStore((s) => s.errorTerminal);
  const resuming = useP2PStore((s) => s.resuming);
  const {
    isMyTurn,
    isHost,
    actsForCurrent,
    actingId,
    controlsBuzzer,
    buzzActingId,
    currentPlayer,
  } = useCurrentPlayer();

  const [playlistUrl, setPlaylistUrl] = useState("");
  const [selectedGap, setSelectedGap] = useState<number | null>(null);
  const [buzzGap, setBuzzGap] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [guessDraft, setGuessDraft] = useState<GuessDraft>(EMPTY_GUESS_DRAFT);

  const navigation = useNavigation();
  // Set once the user confirmed leaving (or used an in-app leave button)
  const leaveConfirmed = useRef(false);
  const inActiveRoom = connectionStatus !== "error" && phase !== "finished";

  // Reload / cold start: the transport's module state died with the page, so
  // rebuild it from storage instead of sitting on a lobby that never connects.
  useEffect(() => {
    if (!params.code) return;
    if (useP2PStore.getState().status !== "disconnected") return;
    void resume({
      code: params.code,
      name: params.name ?? "",
      isHost: params.host === "true",
    });
  }, [params.code, params.host, params.name]);

  useEffect(() => {
    return () => {
      // ONLY on a real exit. An unmount from a remount (StrictMode in dev,
      // router re-mount, font reload) must not send a leave — for the host
      // that closes the room outright.
      if (leaveConfirmed.current) leave();
    };
  }, []);

  // Back button / back gesture: confirm before dropping out of a live room
  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (e) => {
      if (leaveConfirmed.current || !inActiveRoom) return;
      e.preventDefault();
      const proceed = () => {
        leaveConfirmed.current = true;
        navigation.dispatch(e.data.action);
      };
      if (Platform.OS === "web") {
        if (
          window.confirm("Leave the game? You'll be removed from the room.")
        ) {
          proceed();
        } else if (params.code) {
          // The browser already popped the URL — push the game URL back
          const url =
            `/game?code=${encodeURIComponent(params.code)}` +
            `&host=${encodeURIComponent(params.host ?? "false")}` +
            `&name=${encodeURIComponent(params.name ?? "")}`;
          window.history.pushState(null, "", url);
        }
      } else {
        Alert.alert("Leave the game?", "You'll be removed from the room.", [
          { text: "Stay", style: "cancel" },
          { text: "Leave", style: "destructive", onPress: proceed },
        ]);
      }
    });
    return unsubscribe;
  }, [navigation, inActiveRoom, params.code, params.host, params.name]);

  // Tab close / reload on web: native browser confirmation
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (!inActiveRoom) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [inActiveRoom]);

  useEffect(() => {
    if (lastResult) {
      lastResult.correct ? haptics.success() : haptics.error();
    }
  }, [lastResult]);

  useEffect(() => {
    setBuzzGap(null);
  }, [buzzerId]);

  // Clear gap selection when the phase moves on
  useEffect(() => {
    setSelectedGap(null);
  }, [phase]);

  // Brief hold after every phase switch: the action buttons swap in place,
  // so the second tap of an accidental double-tap would otherwise fire the
  // NEXT screen's action (place → reveal → next round in one mash).
  const [phaseSettled, setPhaseSettled] = useState(true);
  useEffect(() => {
    setPhaseSettled(false);
    const timer = setTimeout(() => setPhaseSettled(true), 700);
    return () => clearTimeout(timer);
  }, [phase]);

  // A fresh song (next round or reroll) starts with a blank guess
  useEffect(() => {
    setGuessDraft(EMPTY_GUESS_DRAFT);
  }, [currentSongId]);

  // In-game errors from the host ("Not your turn", ...) show as a brief toast;
  // fatal errors keep using the banner below via connectionStatus === "error"
  useEffect(() => {
    if (connectionError && connectionStatus === "connected") {
      setToast(connectionError);
      useP2PStore.getState().setLastError(null);
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [connectionError, connectionStatus]);

  const handleGapSelect = useCallback((position: number) => {
    setSelectedGap(position);
    haptics.tap();
  }, []);

  const handleConfirmPlacement = useCallback(() => {
    if (selectedGap === null || actingId == null) return;
    // No extra "Guess" button: whatever is typed locks in with the placement.
    // Sent first, so the host evaluates it against the same song.
    if (guessDraftHasContent(guessDraft)) {
      const album = guessDraft.album.trim();
      dispatch(
        {
          type: "guess-song",
          payload: {
            title: guessDraft.title.trim(),
            artist: guessDraft.artist.trim(),
            year: parseYearGuess(guessDraft.year),
            lengthSec: parseLengthGuess(guessDraft.length),
            album: album === "" ? undefined : album,
          },
        },
        { as: actingId },
      );
      setGuessDraft(EMPTY_GUESS_DRAFT);
    }
    dispatch(
      { type: "place-song", payload: { position: selectedGap } },
      { as: actingId },
    );
    setSelectedGap(null);
    haptics.medium();
  }, [selectedGap, actingId, guessDraft]);

  const handleBuzzGapSelect = useCallback(
    (position: number) => {
      if (buzzActingId == null) return;
      setBuzzGap(position);
      // Provisional pick — the host locks it in if the buzz timer runs out
      dispatch(
        { type: "buzz-select", payload: { position } },
        { as: buzzActingId },
      );
      haptics.tap();
    },
    [buzzActingId],
  );

  const handleConfirmBuzzPlacement = useCallback(() => {
    if (buzzGap === null || buzzActingId == null) return;
    dispatch(
      { type: "buzz-place", payload: { position: buzzGap } },
      { as: buzzActingId },
    );
    setBuzzGap(null);
    haptics.medium();
  }, [buzzGap, buzzActingId]);

  const handleStartGame = useCallback(() => {
    dispatch({
      type: "start-game",
      payload: { playlistUrl: playlistUrl.trim() },
    });
  }, [playlistUrl]);

  const handleNextRound = useCallback(() => {
    dispatch({ type: "next-round" });
  }, []);

  const handleSkipSong = useCallback(() => {
    if (actingId == null) return;
    dispatch({ type: "skip-song" }, { as: actingId });
    haptics.tap();
  }, [actingId]);

  // Who the next round belongs to — players are in seat order, same as the
  // host's advanceTurn walks them
  const nextPlayerName = React.useMemo(() => {
    if (players.length === 0 || currentPlayerId == null) return null;
    const index = players.findIndex((p) => p.id === currentPlayerId);
    if (index === -1) return null;
    return players[(index + 1) % players.length]?.name ?? null;
  }, [players, currentPlayerId]);

  const actingTokens = actsForCurrent ? (currentPlayer?.tokens ?? 0) : 0;
  const canReroll =
    skipRules.enabled && actsForCurrent && actingTokens >= skipRules.cost;

  const handleReveal = useCallback(() => {
    dispatch({ type: "reveal-song" });
  }, []);

  const handleRematch = useCallback(() => {
    dispatch({ type: "rematch" });
  }, []);

  const handleGoHome = useCallback(() => {
    leaveConfirmed.current = true;
    leave();
    router.replace("/");
  }, []);

  const code = params.code ?? "";

  // Table mode: pass-and-play with 2+ local players turns the host device
  // into a shared table — one zone per player on this device, each with its
  // own buttons, instead of the single first-person view. Online peers keep
  // the classic view on their own devices.
  const localPlayerCount = players.filter((p) => p.isLocal).length;
  const tableMode =
    isHost &&
    localPlayerCount >= 2 &&
    (phase === "playing" || phase === "bitster-window" || phase === "reveal");

  // A playlist link that was entered but didn't check out blocks the start —
  // starting anyway would silently swap it for the demo list. An EMPTY link
  // is fine: that's a deliberate demo game (runs without music).
  const playlistBlocked = playlistUrl.trim() !== "" && playlistName == null;
  const demoGame = playlistUrl.trim() === "" && playlistName == null;

  const handleRetry = useCallback(() => {
    // Without a name we can never complete the join handshake — start over
    if (!params.name || !code) {
      leaveConfirmed.current = true;
      leave();
      router.replace("/");
      return;
    }
    // Route through resume(): after a reload the transport has no idea what
    // role we had, and rejoinRoom would then join our own room as a guest.
    void resume({ code, name: params.name, isHost: params.host === "true" });
  }, [code, params.name, params.host]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Red pulse when a round timer enters its last seconds (configurable) */}
      <TimerFlash
        deadline={
          phase === "playing"
            ? placeDeadline
            : phase === "bitster-window"
              ? buzzDeadline
              : null
        }
      />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>bitster</Text>
        <View style={styles.headerRight}>
          <Text style={styles.headerCode}>{code}</Text>
          <StatusDot status={connectionStatus} />
        </View>
      </View>

      {/* Connection error banner */}
      {connectionStatus === "error" && connectionError && (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorBannerText}>{connectionError}</Text>
          <View style={styles.errorButtons}>
            {/* Retrying a room that is gone only re-fetches the same answer */}
            {!errorTerminal && (
              <Button
                title="Retry"
                onPress={handleRetry}
                variant="secondary"
                compact
                label="Retry connection"
              />
            )}
            <Button
              title="Home"
              onPress={handleGoHome}
              variant="ghost"
              compact
              label="Go back to home screen"
            />
          </View>
        </View>
      )}

      {/* Connecting indicator */}
      {connectionStatus === "connecting" && (
        <View style={styles.connectingBanner}>
          <Text style={styles.connectingText}>
            {resuming === "self"
              ? "Reconnecting — your cards are safe..."
              : resuming === "host"
                ? "Host is reconnecting..."
                : "Connecting to room..."}
          </Text>
        </View>
      )}

      {/* Transient in-game error toast */}
      {toast && (
        <View style={styles.toast} accessibilityRole="alert">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}

      {/* Playlist name banner */}
      {playlistName && phase !== "lobby" && (
        <View style={styles.playlistBanner}>
          <Text style={styles.playlistName} numberOfLines={1}>
            ♫ {playlistName}
          </Text>
        </View>
      )}

      {/* Content */}
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentInner}
      >
        {phase === "lobby" && (
          <LobbyView
            code={code}
            playlistUrl={playlistUrl}
            onPlaylistUrlChange={setPlaylistUrl}
            onStartGame={handleStartGame}
            onLeave={handleGoHome}
          />
        )}

        {tableMode ? (
          <TableModeView
            selectedGap={selectedGap}
            onGapSelect={handleGapSelect}
            guessDraft={guessDraft}
            onGuessDraftChange={setGuessDraft}
            onConfirmPlacement={handleConfirmPlacement}
            onSkipSong={handleSkipSong}
            canReroll={canReroll}
            skipCost={skipRules.cost}
            buzzGap={buzzGap}
            onBuzzGapSelect={handleBuzzGapSelect}
            onConfirmBuzzPlacement={handleConfirmBuzzPlacement}
            onReveal={handleReveal}
            onNextRound={handleNextRound}
            nextPlayerName={nextPlayerName}
            actionsEnabled={phaseSettled}
          />
        ) : (
          <>
            {phase === "playing" && (
              <PlayingView
                selectedGap={selectedGap}
                onGapSelect={handleGapSelect}
                guessDraft={guessDraft}
                onGuessDraftChange={setGuessDraft}
              />
            )}

            {phase === "bitster-window" && (
              <BitsterWindowView
                buzzGap={buzzGap}
                onBuzzGapSelect={handleBuzzGapSelect}
              />
            )}

            {phase === "reveal" && <RevealView />}
          </>
        )}

        {phase === "finished" && <FinishedView />}
      </ScrollView>

      {/* Your birb rides along in the corner, reacting to the game */}
      <CompanionBirb />

      {/* Bottom Bar */}
      <BottomBar>
        {phase === "lobby" && isHost && (
          <>
            {playlistBlocked && (
              <Text style={styles.startHint}>
                Couldn't use that playlist — fix the link, or clear it to play
                the demo game
              </Text>
            )}
            {demoGame && (
              <Text style={styles.startHint}>
                No playlist set — starts the built-in demo game (no music)
              </Text>
            )}
            <Button
              title="Start Game"
              onPress={handleStartGame}
              disabled={players.length < 2 || playlistBlocked}
              cooldownMs={2000}
              label="Start the game"
            />
          </>
        )}

        {/* The reroll lives HERE, away from the guess form — it kept getting
            fat-fingered while typing a guess */}
        {/* In table mode the zones own every phase action — the bottom bar
            would duplicate (and mis-attribute) them */}
        {!tableMode && phase === "playing" && actsForCurrent && (
          <View style={styles.playActions}>
            {canReroll && (
              <Button
                title={
                  skipRules.cost === 0 ? "🎲 Reroll" : `🎲 Reroll −${skipRules.cost}★`
                }
                onPress={handleSkipSong}
                variant="ghost"
                compact
                cooldownMs={2000}
                disabled={!phaseSettled}
                label={
                  skipRules.cost === 0
                    ? "Reroll this song, free in this mode"
                    : `Reroll this song, costs ${skipRules.cost} star tokens`
                }
              />
            )}
            {selectedGap !== null && (
              <Button
                title="Place Here"
                big
                onPress={handleConfirmPlacement}
                cooldownMs={1500}
                disabled={!phaseSettled}
                style={styles.flex1}
                label="Confirm song placement"
              />
            )}
          </View>
        )}

        {!tableMode && phase === "bitster-window" && controlsBuzzer && buzzGap !== null && (
          <Button
            title="Place Here"
            big
            onPress={handleConfirmBuzzPlacement}
            cooldownMs={1500}
            disabled={!phaseSettled}
            label="Confirm buzz placement"
          />
        )}

        {/* No reveal while a bitster challenge is running — the buzzer's
            countdown decides when the window closes */}
        {!tableMode &&
          phase === "bitster-window" &&
          buzzerId == null &&
          (isMyTurn || isHost) && (
            <Button
              title="Reveal →"
              big
              onPress={handleReveal}
              cooldownMs={1500}
              disabled={!phaseSettled}
              label="Reveal the song year"
            />
          )}

        {!tableMode && phase === "reveal" && (isMyTurn || isHost) && (
          <Button
            title={
              nextPlayerName ? `Next Round → ${nextPlayerName}` : "Next Round →"
            }
            big
            onPress={handleNextRound}
            cooldownMs={1500}
            disabled={!phaseSettled}
            label={
              nextPlayerName
                ? `Start next round — ${nextPlayerName} is up`
                : "Start next round"
            }
          />
        )}

        {phase === "finished" && (
          <View style={styles.finishedButtons}>
            <Button
              title="Home"
              onPress={handleGoHome}
              variant="ghost"
              style={styles.flex1}
              label="Return to home screen"
            />
            <Button
              title="Rematch"
              onPress={handleRematch}
              cooldownMs={2000}
              style={styles.flex1}
              label="Start a new game with same players"
            />
          </View>
        )}
      </BottomBar>
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((COLORS) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      // Transparent on purpose: the Stack paints the veil over the shader
      backgroundColor: "transparent",
    },
    header: {
      height: LAYOUT.headerHeight,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: SPACE.xl,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    headerTitle: {
      fontSize: FONT.size["2xl"],
      fontWeight: FONT.weight.black,
      color: COLORS.accent,
      letterSpacing: FONT.tracking.widest,
    },
    headerRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.sm,
    },
    headerCode: {
      fontSize: FONT.size.lg,
      fontWeight: FONT.weight.bold,
      letterSpacing: FONT.tracking.widest,
      color: COLORS.textPrimary,
      backgroundColor: COLORS.secondary,
      paddingVertical: 2,
      paddingHorizontal: SPACE.md,
      borderRadius: RADIUS.sm,
      overflow: "hidden",
    },
    errorBanner: {
      padding: SPACE.lg,
      backgroundColor: COLORS.errorLight,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.error,
      alignItems: "center",
      gap: SPACE.md,
    },
    errorBannerText: {
      fontSize: FONT.size.base,
      color: COLORS.error,
      textAlign: "center",
      fontWeight: FONT.weight.medium,
    },
    errorButtons: {
      flexDirection: "row",
      gap: SPACE.md,
    },
    connectingBanner: {
      paddingVertical: SPACE.sm,
      paddingHorizontal: SPACE.xl,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.warning,
      backgroundColor: COLORS.warningLight,
      alignItems: "center",
    },
    connectingText: {
      fontSize: FONT.size.base,
      color: COLORS.warning,
      fontWeight: FONT.weight.medium,
    },
    toast: {
      paddingVertical: SPACE.sm,
      paddingHorizontal: SPACE.xl,
      backgroundColor: COLORS.warningLight,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.warning,
      alignItems: "center",
    },
    toastText: {
      fontSize: FONT.size.base,
      color: COLORS.warning,
      fontWeight: FONT.weight.medium,
      textAlign: "center",
    },
    playlistBanner: {
      paddingVertical: SPACE.sm,
      paddingHorizontal: SPACE.xl,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
      backgroundColor: COLORS.bgCard,
    },
    playlistName: {
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
      textAlign: "center",
      fontWeight: FONT.weight.medium,
    },
    content: {
      flex: 1,
    },
    contentInner: {
      padding: SPACE.xl,
      paddingBottom: SPACE["4xl"],
    },
    finishedButtons: {
      flexDirection: "row",
      gap: SPACE.md,
    },
    playActions: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: SPACE.md,
    },
    startHint: {
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
      textAlign: "center",
      marginBottom: SPACE.sm,
    },
    flex1: {
      flex: 1,
    },
  }),
);
