import { RevealCard } from "@/components/game/RevealCard";
import { SaveTrackButton } from "@/components/game/SaveTrackButton";
import { Timeline } from "@/components/game/Timeline";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Pressable } from "@/components/ui/Pressable";
import {
  answerDailyGenre,
  createDaily,
  currentDailySong,
  dailyGrid,
  dailyKey,
  dailyScore,
  DAILY_SONG_COUNT,
  demoDailySongs,
  demoGenreFor,
  nextDaily,
  placeDaily,
  type DailyState,
  type StoredDaily,
} from "@/game/daily";
import type { Song } from "@/game/types";
import { getProvider } from "@/streaming/registry";
import { useStreamingStore } from "@/streaming/store";
import { createThemedStyles } from "@/theme/themedStyles";
import { DISPLAY_FONT, FONT, LAYOUT, SPACE } from "@/utils/constants";
import { log } from "@/utils/logger";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const storageKey = (dateKey: string) => `dailyDive:result:${dateKey}`;
const RANDOM_START_KEY = "dailyDive:randomStart";

/** Same aim as the multiplayer setting: land mid-song, leave 45s to listen */
function randomStartMs(durationMs: number | undefined): number | undefined {
  if (durationMs === undefined || durationMs < 60_000) return undefined;
  const max = Math.min(durationMs * 0.6, durationMs - 45_000);
  if (max <= 0) return undefined;
  return Math.floor(Math.random() * max);
}

type Screen = "loading" | "playing" | "done" | "error";

/**
 * Daily Dive — the solo mode. Once a day: ten songs from your own library
 * (demo pool without Spotify), placed one by one into a single timeline.
 * POC: result is stored locally, one official run per day, practice runs free.
 */
export default function DailyScreen() {
  const styles = useStyles();
  const [screen, setScreen] = useState<Screen>("loading");
  const [state, setState] = useState<DailyState | null>(null);
  const [stored, setStored] = useState<StoredDaily | null>(null);
  const [selectedGap, setSelectedGap] = useState<number | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [demo, setDemo] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  /** True for a rerun after today's official result is already in */
  const practiceRef = useRef(false);
  const playedUriRef = useRef<string | null>(null);
  /** Genre per artist id, fetched ahead while the song plays; null = none known */
  const genreRef = useRef(new Map<string, string | null>());
  const [randomStart, setRandomStart] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(RANDOM_START_KEY).then(
      (v) => setRandomStart(v === "1"),
      () => {},
    );
  }, []);

  const toggleRandomStart = useCallback(() => {
    setRandomStart((v) => {
      AsyncStorage.setItem(RANDOM_START_KEY, v ? "0" : "1").catch(() => {});
      return !v;
    });
  }, []);

  const today = dailyKey();

  // -- Setup: stored result or a fresh dive --

  const startDive = useCallback(async () => {
    setScreen("loading");
    setSelectedGap(null);
    setPlaybackError(null);

    let songs: Song[] = [];
    let isDemo = true;
    const { activeProviderId, authStatus } = useStreamingStore.getState();
    const provider = activeProviderId ? getProvider(activeProviderId) : null;
    if (authStatus === "authenticated" && provider?.library.buildRandomPool) {
      try {
        songs = await provider.library.buildRandomPool({
          target: DAILY_SONG_COUNT,
          onProgress: (done, total) => setProgress({ done, total }),
        });
        isDemo = false;
      } catch (err) {
        log.warn("daily", `Pool build failed, falling back to demo: ${err}`);
      }
    }
    setProgress(null);
    // Too few real songs is no dive — deal the deterministic demo hand instead
    if (songs.length < 3) {
      songs = demoDailySongs(today);
      isDemo = true;
    }
    setDemo(isDemo);
    setState(createDaily(songs.slice(0, DAILY_SONG_COUNT), today));
    setScreen("playing");
  }, [today]);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(storageKey(today))
      .then((raw) => {
        if (cancelled) return;
        if (raw) {
          setStored(JSON.parse(raw) as StoredDaily);
          setScreen("done");
        } else {
          void startDive();
        }
      })
      .catch(() => {
        if (!cancelled) void startDive();
      });
    return () => {
      cancelled = true;
    };
  }, [today, startDive]);

  // -- Playback: start the current song, stop on the way out --

  const song = state ? currentDailySong(state) : null;
  const phase = state?.phase ?? null;

  useEffect(() => {
    if (phase !== "playing" || !song || song.uri.startsWith("mock:")) return;
    if (playedUriRef.current === song.uri) return;
    playedUriRef.current = song.uri;
    const { activeProviderId } = useStreamingStore.getState();
    const provider = activeProviderId ? getProvider(activeProviderId) : null;
    const positionMs = randomStart ? randomStartMs(song.durationMs) : undefined;
    provider?.player.play(song.uri, positionMs).then(
      () => setPlaybackError(null),
      (err) => {
        log.warn("daily", `Playback failed: ${err}`);
        setPlaybackError(
          err instanceof Error ? err.message : "Playback failed",
        );
      },
    );
  }, [phase, song, randomStart]);

  // Prefetch the genre while the song is still playing. Fail-open: no artist
  // id, no provider support, or an empty answer simply means no bonus question.
  useEffect(() => {
    if (phase !== "playing" || !song || demo) return;
    const artistId = song.artistId;
    if (!artistId || genreRef.current.has(artistId)) return;
    const { activeProviderId } = useStreamingStore.getState();
    const provider = activeProviderId ? getProvider(activeProviderId) : null;
    const fetchGenres = provider?.library.getArtistGenres;
    if (!fetchGenres) return;
    fetchGenres(artistId).then(
      (genres) => genreRef.current.set(artistId, genres[0] ?? null),
      () => genreRef.current.set(artistId, null),
    );
  }, [phase, song, demo]);

  useEffect(() => {
    return () => {
      // Leaving the dive must not leave the music running
      if (!playedUriRef.current) return;
      const { activeProviderId } = useStreamingStore.getState();
      const provider = activeProviderId ? getProvider(activeProviderId) : null;
      provider?.player.pause().catch(() => {});
    };
  }, []);

  // -- Actions --

  const handlePlace = useCallback(() => {
    if (!state || selectedGap === null) return;
    const current = currentDailySong(state);
    const genre = !current
      ? null
      : demo
        ? demoGenreFor(current.id)
        : current.artistId
          ? (genreRef.current.get(current.artistId) ?? null)
          : null;
    setState(placeDaily(state, selectedGap, genre));
    setSelectedGap(null);
  }, [state, selectedGap, demo]);

  const handleGenreAnswer = useCallback(
    (option: string) => {
      if (!state) return;
      setState(answerDailyGenre(state, option));
    },
    [state],
  );

  const handleNext = useCallback(() => {
    if (!state) return;
    const next = nextDaily(state);
    setState(next);
    if (next.phase === "finished") {
      const { score, total } = dailyScore(next);
      const result: StoredDaily = {
        dateKey: next.dateKey,
        score,
        total,
        grid: dailyGrid(next),
        demo,
      };
      // Practice runs never overwrite the day's official result
      if (!practiceRef.current) {
        setStored(result);
        AsyncStorage.setItem(storageKey(today), JSON.stringify(result)).catch(
          (err) => log.warn("daily", `Could not store result: ${err}`),
        );
      }
      const { activeProviderId } = useStreamingStore.getState();
      const provider = activeProviderId ? getProvider(activeProviderId) : null;
      provider?.player.pause().catch(() => {});
      setScreen("done");
    }
  }, [state, demo, today]);

  const handlePractice = useCallback(() => {
    practiceRef.current = true;
    playedUriRef.current = null;
    void startDive();
  }, [startDive]);

  // -- Render --

  const finishedRun =
    state?.phase === "finished" && practiceRef.current ? state : null;
  const shown: StoredDaily | null = finishedRun
    ? {
        dateKey: finishedRun.dateKey,
        ...dailyScore(finishedRun),
        grid: dailyGrid(finishedRun),
        demo,
      }
    : stored;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          label="Back to home"
          style={styles.backBtn}
        >
          <Text style={styles.backText}>←</Text>
        </Pressable>
        <Text style={styles.title}>🌊 DAILY DIVE</Text>
        <Chip
          label="🎲 mid-song"
          selected={randomStart}
          onPress={toggleRandomStart}
        />
        <Text style={styles.date}>{today}</Text>
      </View>

      {screen === "loading" && (
        <View style={styles.center}>
          <Text style={styles.loadingText}>
            {progress
              ? `Collecting songs… ${progress.done}/${progress.total}`
              : "Preparing today's dive…"}
          </Text>
        </View>
      )}

      {screen === "playing" && state && state.phase === "playing" && song && (
        <ScrollView contentContainerStyle={styles.playArea}>
          <Text style={styles.roundLabel}>
            SONG {state.index + 1} / {state.songs.length}
          </Text>
          {demo ? (
            // Demo has no audio — without naming the song there would be
            // nothing to go on at all. The year stays the secret.
            <View style={styles.demoSong}>
              <Text style={styles.demoTitle}>{song.name}</Text>
              <Text style={styles.hint}>{song.artist}</Text>
              <Text style={styles.hintSmall}>Demo dive — no Spotify, no audio</Text>
            </View>
          ) : (
            <Text style={styles.hint}>🎧 Listen… where does it belong?</Text>
          )}
          {playbackError != null && (
            <Text style={styles.error}>{playbackError}</Text>
          )}
          <Timeline
            cards={state.timeline}
            interactive
            selectedGap={selectedGap}
            onGapSelect={setSelectedGap}
          />
          <Button
            title="Lock it in"
            onPress={handlePlace}
            disabled={selectedGap === null}
            label="Place the song in the selected gap"
            style={styles.action}
          />
        </ScrollView>
      )}

      {screen === "playing" && state?.phase === "genre" && state.genreQuestion && (
        <ScrollView contentContainerStyle={styles.playArea}>
          <Text style={styles.roundLabel}>🎸 BONUS ROUND</Text>
          <Text style={styles.hint}>
            One more star on the line — which genre is this?
          </Text>
          <View style={styles.genreChips}>
            {state.genreQuestion.options.map((option) => (
              <Chip
                key={option}
                label={option}
                onPress={() => handleGenreAnswer(option)}
              />
            ))}
          </View>
        </ScrollView>
      )}

      {screen === "playing" && state?.phase === "reveal" && state.lastResult && (
        <ScrollView contentContainerStyle={styles.playArea}>
          <RevealCard
            correct={state.lastResult.correct}
            song={state.lastResult.song}
          />
          {state.lastResult.genre && (
            <Text
              style={
                state.lastResult.genre.hit ? styles.genreHit : styles.genreMiss
              }
            >
              {state.lastResult.genre.hit
                ? `🎸 Genre: ${state.lastResult.genre.correct} — bonus star!`
                : `🎸 Genre was ${state.lastResult.genre.correct}, not ${state.lastResult.genre.picked}`}
            </Text>
          )}
          <SaveTrackButton trackId={state.lastResult.song.id} />
          <Button
            title={
              state.index + 1 >= state.songs.length ? "Finish" : "Next song"
            }
            onPress={handleNext}
            label="Continue to the next round"
            style={styles.action}
          />
        </ScrollView>
      )}

      {screen === "done" && shown && (
        <ScrollView contentContainerStyle={styles.playArea}>
          <Text style={styles.scoreBig}>
            {shown.score}/{shown.total}
          </Text>
          <Text style={styles.grid}>{shown.grid}</Text>
          <Text style={styles.hint}>
            {finishedRun
              ? "Practice run — doesn't count"
              : "Today's dive is done. Come back tomorrow! 🌊"}
          </Text>
          {state?.phase === "finished" && state.timeline.length > 0 && (
            <Timeline
              cards={state.timeline}
              interactive={false}
              selectedGap={null}
              onGapSelect={() => {}}
            />
          )}
          <Button
            title="Practice run"
            onPress={handlePractice}
            variant="secondary"
            label="Play another round for practice"
            style={styles.action}
          />
          <Button
            title="Back home"
            onPress={() => router.back()}
            variant="ghost"
            label="Back to the home screen"
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = createThemedStyles((COLORS) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: "transparent",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.md,
      paddingHorizontal: SPACE.xl,
      paddingVertical: SPACE.md,
    },
    backBtn: {
      minWidth: 36,
      minHeight: 36,
      justifyContent: "center",
    },
    backText: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.xl,
    },
    title: {
      fontFamily: DISPLAY_FONT,
      fontSize: FONT.size.xl,
      color: COLORS.accent,
      letterSpacing: 2,
      flex: 1,
    },
    date: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.sm,
    },
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    loadingText: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.lg,
    },
    playArea: {
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: SPACE.lg,
      paddingHorizontal: SPACE.xl,
      paddingVertical: SPACE.xl,
      maxWidth: LAYOUT.maxContentWidth,
      width: "100%",
      alignSelf: "center",
    },
    roundLabel: {
      fontFamily: DISPLAY_FONT,
      fontSize: FONT.size.lg,
      color: COLORS.textPrimary,
      letterSpacing: 2,
    },
    hint: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.base,
      textAlign: "center",
    },
    hintSmall: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.xs,
      opacity: 0.7,
      textAlign: "center",
      marginTop: SPACE.sm,
    },
    demoSong: {
      alignItems: "center",
      gap: 2,
    },
    demoTitle: {
      fontFamily: DISPLAY_FONT,
      fontSize: FONT.size.xl,
      color: COLORS.textPrimary,
      letterSpacing: 1,
    },
    error: {
      color: COLORS.error,
      fontSize: FONT.size.sm,
      textAlign: "center",
    },
    action: {
      minWidth: 220,
    },
    genreChips: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: SPACE.md,
      maxWidth: 420,
    },
    genreHit: {
      color: COLORS.accent,
      fontSize: FONT.size.base,
      textAlign: "center",
    },
    genreMiss: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.base,
      textAlign: "center",
    },
    scoreBig: {
      fontFamily: DISPLAY_FONT,
      fontSize: 72,
      color: COLORS.accent,
      letterSpacing: 4,
    },
    grid: {
      fontSize: FONT.size.xl,
      letterSpacing: 2,
    },
  }),
);
