import { HomeBirb } from "@/components/birb/HomeBirb";
import { ConnectButton } from "@/components/streaming/ConnectButton";
import { ConnectionCheck } from "@/components/streaming/ConnectionCheck";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Pressable } from "@/components/ui/Pressable";
import { generateRoomCode } from "@/game/logic";
import { useGameStore } from "@/game/store";
import { useHistoryStore } from "@/history/store";
import * as p2p from "@/p2p/connection";
import { getProvider } from "@/streaming/registry";
import { useStreamingStore } from "@/streaming/store";
import { createThemedStyles } from "@/theme/themedStyles";
import { FONT, LAYOUT, SPACE } from "@/utils/constants";
import {
  hasAmbiguousChars,
  isValidRoomCode,
  sanitizeRoomCodeInput,
} from "@/utils/roomCode";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Mode = "idle" | "join";

export default function HomeScreen() {
  const styles = useStyles();
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [mode, setMode] = useState<Mode>("idle");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const setRoomCodeStore = useGameStore((s) => s.setRoomCode);
  const authStatus = useStreamingStore((s) => s.authStatus);
  const isAuthenticated = authStatus === "authenticated";
  const hasHistory = useHistoryStore((s) => s.games.length > 0);

  useEffect(() => {
    AsyncStorage.getItem("playerName").then((stored) => {
      if (stored) setName(stored);
    });
  }, []);

  useEffect(() => {
    if (name.length >= 2) {
      AsyncStorage.setItem("playerName", name);
    }
  }, [name]);

  const handleCreate = useCallback(() => {
    if (loading) return;
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters");
      return;
    }
    setError("");
    setLoading(true);
    const code = generateRoomCode();
    setRoomCodeStore(code);
    p2p.createRoom(code, name.trim());
    router.push(
      `/game?code=${code}&host=true&name=${encodeURIComponent(name.trim())}`,
    );
    setLoading(false);
  }, [loading, name, setRoomCodeStore]);

  const handleJoin = useCallback(() => {
    if (loading) return;
    if (name.trim().length < 2) {
      setError("Name must be at least 2 characters");
      return;
    }
    if (!isValidRoomCode(roomCode)) {
      setError("Enter a valid 6-character room code");
      return;
    }
    setError("");
    setLoading(true);
    setRoomCodeStore(roomCode);
    p2p.joinRoom(roomCode, name.trim());
    router.push(
      `/game?code=${roomCode}&host=false&name=${encodeURIComponent(name.trim())}`,
    );
    setLoading(false);
  }, [loading, name, roomCode, setRoomCodeStore]);

  const handleRoomCodeChange = useCallback((text: string) => {
    setRoomCode(sanitizeRoomCodeInput(text));
    // Explain the "vanishing" character instead of silently dropping it
    setError(
      hasAmbiguousChars(text) ? "Room codes never contain 0, 1, I or O" : "",
    );
  }, []);

  const handleStreamingConnect = useCallback(async () => {
    const provider = getProvider("spotify");
    if (!provider) return;
    setError("");
    useStreamingStore.getState().setActiveProvider("spotify");
    try {
      await provider.auth.login();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed";
      setError(`Spotify login failed: ${message}`);
    }
  }, []);

  const handleStreamingDisconnect = useCallback(async () => {
    const provider = getProvider("spotify");
    if (provider) {
      await provider.auth.logout();
      useStreamingStore.getState().setActiveProvider(null);
    }
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.container}
      >
        <View style={styles.content}>
          <Text style={styles.logo} accessibilityRole="header">
            bitster
          </Text>
          <Text style={styles.tagline}>The music guessing game</Text>

          <View style={styles.form}>
            <ConnectButton
              providerName="Spotify"
              providerColor="#1DB954"
              onConnect={handleStreamingConnect}
              onDisconnect={handleStreamingDisconnect}
            />

            <ConnectionCheck />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            {!isAuthenticated && (
              <Text style={styles.hint}>Connect Spotify to play</Text>
            )}

            {isAuthenticated && (
              <>
                <Input
                  placeholder="Your name"
                  label="Enter your player name"
                  value={name}
                  onChangeText={(t) => {
                    setName(t);
                    setError("");
                  }}
                  maxLength={20}
                  autoFocus
                  returnKeyType={mode === "join" ? "next" : "go"}
                />

                <View style={styles.buttonRow}>
                  <Button
                    title="Create Room"
                    onPress={handleCreate}
                    variant={mode === "idle" ? "primary" : "secondary"}
                    loading={loading && mode === "idle"}
                    style={styles.flex1}
                    label="Create a new game room"
                  />
                  <Button
                    title="Join Room"
                    onPress={() => {
                      if (mode === "join") {
                        handleJoin();
                      } else {
                        setMode("join");
                      }
                    }}
                    variant={mode === "join" ? "primary" : "ghost"}
                    loading={loading && mode === "join"}
                    style={styles.flex1}
                    label="Join an existing game room"
                  />
                </View>

                {mode === "join" && (
                  <View style={styles.joinSection}>
                    <Input
                      placeholder="ROOM CODE"
                      label="Enter 6-character room code"
                      value={roomCode}
                      onChangeText={handleRoomCodeChange}
                      maxLength={6}
                      autoCapitalize="characters"
                      returnKeyType="go"
                      onSubmitEditing={handleJoin}
                      style={
                        {
                          letterSpacing: 6,
                          textAlign: "center",
                          fontSize: FONT.size.xl,
                        } as any
                      }
                    />
                    <Button
                      title="Join"
                      onPress={handleJoin}
                      disabled={
                        !isValidRoomCode(roomCode) || name.trim().length < 2
                      }
                      label="Join room with entered code"
                    />
                  </View>
                )}
              </>
            )}

            <Button
              title="🌊 Daily Dive"
              onPress={() => router.push("/daily")}
              variant="secondary"
              label="Play today's solo challenge"
            />
          </View>

          <View style={styles.footerRow}>
            {hasHistory && (
              <Pressable
                onPress={() => router.push("/stats")}
                label="Open your all-time stats"
                style={styles.aboutBtn}
              >
                <Text style={styles.aboutLink}>📊 Stats</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => router.push("/feedback")}
              label="Open the public feedback board"
              style={styles.aboutBtn}
            >
              <Text style={styles.aboutLink}>💬 Feedback</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/about")}
              label="Open info and licenses"
              style={styles.aboutBtn}
            >
              <Text style={styles.aboutLink}>Info & Licenses</Text>
            </Pressable>
          </View>
        </View>

        {/* The house birb: lives in the corner, gets fed with a tap */}
        <View style={styles.birbPerch}>
          <HomeBirb />
        </View>
      </KeyboardAvoidingView>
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
    container: {
      flex: 1,
      justifyContent: "center",
    },
    content: {
      alignItems: "center",
      paddingHorizontal: SPACE["2xl"],
      maxWidth: LAYOUT.maxContentWidth,
      width: "100%",
      alignSelf: "center",
    },
    logo: {
      fontSize: 48,
      fontWeight: FONT.weight.black,
      color: COLORS.accent,
      letterSpacing: 4,
      marginBottom: SPACE.sm,
    },
    tagline: {
      color: COLORS.textSecondary,
      marginBottom: SPACE["4xl"],
      fontSize: FONT.size.lg,
    },
    form: {
      width: "100%",
      gap: SPACE.lg,
    },
    hint: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.base,
      textAlign: "center",
    },
    error: {
      color: COLORS.error,
      fontSize: FONT.size.base,
      textAlign: "center",
    },
    buttonRow: {
      flexDirection: "row",
      gap: SPACE.md,
    },
    flex1: {
      flex: 1,
    },
    joinSection: {
      gap: SPACE.md,
    },
    footerRow: {
      flexDirection: "row",
      gap: SPACE.xl,
      marginTop: SPACE["2xl"],
    },
    aboutBtn: {
      minHeight: 36,
      justifyContent: "center",
    },
    aboutLink: {
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
      opacity: 0.7,
      textAlign: "center",
    },
    birbPerch: {
      position: "absolute",
      right: SPACE.xl,
      bottom: SPACE.xl,
    },
  }),
);
