import React, { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useGameStore } from "@/game/store";
import { useCurrentPlayer } from "@/hooks/useCurrentPlayer";
import { dispatch } from "@/p2p/connection";
import { MAX_POT_TRACKS_PER_PLAYER } from "@/game/types";
import { getProvider } from "@/streaming/registry";
import { useStreamingStore } from "@/streaming/store";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Pressable } from "@/components/ui/Pressable";
import { FONT, RADIUS, SPACE, LABEL_STYLE } from "@/utils/constants";
import { createThemedStyles } from "@/theme/themedStyles";

/** A Surprise-Me contribution per click — small enough to stay snappy */
const SURPRISE_CONTRIBUTION = 60;

type Busy = "link" | "random" | null;

/**
 * The shared playlist pot: EVERY player (not just the host) throws playlists
 * in. Each contribution is resolved on the contributor's own device — since
 * the Feb 2026 Spotify changes, playlist contents are only served to their
 * owner — and travels to the host as a plain track list (contribute-pot).
 * Peers only ever see counts and labels; the tracks are the answers.
 */
export function PotPanel() {
  const styles = useStyles();
  const pot = useGameStore((s) => s.pot);
  const { myPeerId } = useCurrentPlayer();

  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  const mine = pot.find((c) => c.playerId === myPeerId);
  const remaining = MAX_POT_TRACKS_PER_PLAYER - (mine?.count ?? 0);
  const total = pot.reduce((sum, c) => sum + c.count, 0);

  const provider = () => {
    const providerId = useStreamingStore.getState().activeProviderId;
    return providerId ? getProvider(providerId) : null;
  };

  const handleAddLink = async () => {
    const p = provider();
    const trimmed = url.trim();
    if (!p || !trimmed) return;
    setError(null);
    setLastAdded(null);
    const playlistId = p.library.parsePlaylistUrl(trimmed);
    if (!playlistId) {
      setError("That doesn't look like a playlist link.");
      return;
    }
    if (!p.library.fetchPlaylistTracks) {
      setError("This streaming service can't contribute playlists yet.");
      return;
    }
    setBusy("link");
    try {
      let label = "Playlist";
      try {
        label = (await p.library.getPlaylistMeta(playlistId)).name;
      } catch {
        // Cosmetic only — an unreadable name must not block the contribution
      }
      const tracks = await p.library.fetchPlaylistTracks(playlistId, remaining);
      if (tracks.length === 0) {
        setError(
          "Couldn't read any songs — the pot only takes playlists you own or collaborate on.",
        );
        return;
      }
      dispatch({ type: "contribute-pot", payload: { label, tracks } });
      setUrl("");
      setLastAdded(`${label} · ${tracks.length} songs in!`);
    } catch {
      setError("Couldn't read that playlist — check the link and your connection.");
    } finally {
      setBusy(null);
    }
  };

  const handleSurprise = async () => {
    const p = provider();
    if (!p?.library.buildRandomPool) {
      setError("Surprise contributions need a connected streaming account.");
      return;
    }
    setError(null);
    setLastAdded(null);
    setBusy("random");
    try {
      const tracks = await p.library.buildRandomPool({
        target: Math.min(SURPRISE_CONTRIBUTION, remaining),
      });
      if (tracks.length === 0) {
        setError("Found no playable songs in your own playlists.");
        return;
      }
      dispatch({
        type: "contribute-pot",
        payload: { label: "🎲 Surprise Mix", tracks },
      });
      setLastAdded(`🎲 ${tracks.length} surprise songs in!`);
    } catch {
      setError("Couldn't collect surprise songs right now.");
    } finally {
      setBusy(null);
    }
  };

  const handleClear = () => {
    setLastAdded(null);
    dispatch({ type: "clear-pot" });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        🍲 THE POT {total > 0 ? `· ${total} SONGS` : ""}
      </Text>
      <Text style={styles.hint}>
        Everyone throws their own playlists in — the game mixes one big pot.
        Your own songs never land in your own round.
      </Text>

      {pot.length > 0 && (
        <View style={styles.list}>
          {pot.map((c) => (
            <View key={c.playerId} style={styles.row}>
              <Text style={styles.rowName} numberOfLines={1}>
                {c.playerName}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {c.count} songs
                {c.labels.length > 0 ? ` · ${c.labels.join(", ")}` : ""}
              </Text>
              {c.playerId === myPeerId && (
                <Pressable
                  onPress={handleClear}
                  label="Remove my songs from the pot"
                  style={styles.removeBtn}
                >
                  <Text style={styles.removeText}>✕</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}

      {remaining > 0 ? (
        <>
          <View style={styles.addRow}>
            <View style={styles.addInput}>
              <Input
                placeholder="Your Spotify playlist URL"
                label="Contribute a playlist you own"
                value={url}
                onChangeText={setUrl}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={() => void handleAddLink()}
              />
            </View>
            <Button
              title={busy === "link" ? "…" : "THROW IN"}
              onPress={() => void handleAddLink()}
              variant="secondary"
              disabled={busy !== null || url.trim().length === 0}
              loading={busy === "link"}
              label="Add this playlist to the pot"
            />
          </View>
          <Button
            title={busy === "random" ? "COLLECTING…" : "🎲 SURPRISE CONTRIBUTION"}
            onPress={() => void handleSurprise()}
            variant="secondary"
            disabled={busy !== null}
            loading={busy === "random"}
            label="Contribute random songs from your own playlists"
          />
        </>
      ) : (
        <Text style={styles.hint}>
          Your pile is full ({MAX_POT_TRACKS_PER_PLAYER} songs) — that's plenty
          of ammo.
        </Text>
      )}

      {lastAdded && <Text style={styles.okHint}>✓ {lastAdded}</Text>}
      {error && <Text style={styles.errorHint}>✗ {error}</Text>}
    </View>
  );
}

const useStyles = createThemedStyles((COLORS) =>
  StyleSheet.create({
    container: {
      width: "100%",
      gap: SPACE.sm,
    },
    title: {
      ...LABEL_STYLE,
      color: COLORS.textSecondary,
    },
    hint: {
      color: COLORS.textSecondary,
      fontSize: FONT.size.sm,
      lineHeight: 18,
    },
    list: {
      gap: SPACE.xs,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.sm,
      paddingVertical: SPACE.xs,
      paddingHorizontal: SPACE.md,
      borderRadius: RADIUS.md,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bgCard,
    },
    rowName: {
      fontSize: FONT.size.base,
      fontWeight: FONT.weight.semibold,
      color: COLORS.textPrimary,
      maxWidth: "35%",
    },
    rowMeta: {
      flex: 1,
      fontSize: FONT.size.sm,
      color: COLORS.textSecondary,
    },
    removeBtn: {
      minHeight: 32,
      minWidth: 32,
      alignItems: "center",
      justifyContent: "center",
    },
    removeText: {
      color: COLORS.error,
      fontSize: FONT.size.md,
    },
    addRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.sm,
    },
    addInput: {
      flex: 1,
    },
    okHint: {
      color: COLORS.success,
      fontSize: FONT.size.sm,
    },
    errorHint: {
      color: COLORS.error,
      fontSize: FONT.size.sm,
    },
  }),
);
