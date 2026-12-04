import { Button } from "@/components/ui/Button";
import { haptics } from "@/hooks/useHaptics";
import { getProvider } from "@/streaming/registry";
import { useStreamingStore } from "@/streaming/store";
import React, { useCallback, useEffect, useState } from "react";

interface SaveTrackButtonProps {
  /** Provider track id (Song.id) — NOT the uri */
  trackId: string;
}

type SaveState = "idle" | "saving" | "saved" | "failed";

/**
 * "Save this banger": puts the revealed song into the signed-in user's own
 * streaming library. Renders nothing when there is no provider, no login, or
 * the provider can't save — mock games and demo dives simply don't show it.
 */
export function SaveTrackButton({ trackId }: SaveTrackButtonProps) {
  const providerId = useStreamingStore((s) => s.activeProviderId);
  const authStatus = useStreamingStore((s) => s.authStatus);
  const [state, setState] = useState<SaveState>("idle");
  const [message, setMessage] = useState<string | null>(null);

  // A new song means a new decision — forget the old button state
  useEffect(() => {
    setState("idle");
    setMessage(null);
  }, [trackId]);

  const provider = providerId ? getProvider(providerId) : null;
  const saveTrack = provider?.library.saveTrack;

  const handleSave = useCallback(async () => {
    if (!saveTrack || state === "saving" || state === "saved") return;
    setState("saving");
    setMessage(null);
    try {
      await saveTrack(trackId);
      setState("saved");
      haptics.success();
    } catch (err) {
      setState("failed");
      setMessage(err instanceof Error ? err.message : "Save failed");
      haptics.error();
    }
  }, [saveTrack, state, trackId]);

  if (!saveTrack || authStatus !== "authenticated" || !trackId) return null;

  const title =
    state === "saved"
      ? "💚 Saved!"
      : state === "saving"
        ? "Saving…"
        : state === "failed"
          ? `⚠ ${message ?? "Save failed"} — retry?`
          : `➕ Save to ${provider?.name ?? "library"}`;

  return (
    <Button
      title={title}
      onPress={handleSave}
      variant={state === "saved" ? "secondary" : "ghost"}
      compact
      disabled={state === "saving" || state === "saved"}
      label={
        state === "saved"
          ? "Song saved to your library"
          : `Save this song to your ${provider?.name ?? "streaming"} library`
      }
    />
  );
}
