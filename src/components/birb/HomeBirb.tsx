import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";
import { useBirbLife } from "./useBirbLife";
import { birbFor } from "@/birb/avatar";
import {
  feedBirb,
  loadFeedState,
  satietyFor,
  saveFeedState,
  type BirbFeedState,
} from "@/birb/feed";
import { Pressable } from "@/components/ui/Pressable";
import { haptics } from "@/hooks/useHaptics";
import { useTheme } from "@/theme/themedStyles";
import { FONT } from "@/utils/constants";
import { Birb, type BirbMood } from "./Birb";

const NATIVE_DRIVER = Platform.OS !== "web";

/** Everyone's home pet is the same classic birb — your in-game avatar is yours */
const HOME_BIRB = birbFor("bitster-home-birb");

const BIRB_SIZE = 72;
const PECK_MS = 1100;

/**
 * The home-screen companion with the koi-pond feeding loop: tap the birb,
 * a crumb drops, it pecks, gets a bit fuller — and slowly gets hungry again
 * over the days. Local AsyncStorage state, zero gameplay effect.
 */
export function HomeBirb() {
  const enabled = useTheme().effects.birb;
  const [feed, setFeed] = useState<BirbFeedState | null>(null);
  const [pecking, setPecking] = useState(false);
  const [crumbs, setCrumbs] = useState<number[]>([]);
  const [hearts, setHearts] = useState<number[]>([]);
  const peckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(0);

  useEffect(() => {
    let alive = true;
    void loadFeedState(Date.now()).then((s) => {
      if (alive) setFeed(s);
    });
    return () => {
      alive = false;
      if (peckTimer.current) clearTimeout(peckTimer.current);
    };
  }, []);

  const handleFeed = useCallback(() => {
    if (!feed) return;
    const next = feedBirb(feed, Date.now());
    setFeed(next);
    saveFeedState(next);
    haptics.tap();

    const id = nextId.current++;
    setCrumbs((c) => [...c.slice(-3), id]);
    if (next.fullness > 0.8) setHearts((h) => [...h.slice(-3), id]);

    setPecking(true);
    if (peckTimer.current) clearTimeout(peckTimer.current);
    peckTimer.current = setTimeout(() => setPecking(false), PECK_MS);
  }, [feed]);

  // Free birb: wanders the whole home screen; feeding freezes it in place.
  // Hooks run unconditionally — the early return below comes after them.
  const hold: BirbMood | null = pecking ? "eating" : null;
  const { mood, pos, facing } = useBirbLife({
    size: BIRB_SIZE,
    hold,
    avoidCenterColumn: true,
  });

  if (!enabled || !feed) return null;

  const satiety = satietyFor(feed.fullness);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.roamer,
          { transform: [{ translateX: pos.x }, { translateY: pos.y }] },
        ]}
        pointerEvents="box-none"
      >
        <Pressable
          onPress={handleFeed}
          label={`Feed the birb — ${satiety}, fed ${feed.totalFeeds} times`}
          // No focus ring: a pink box around the pet after every tap reads as
          // a broken frame, not as a11y (the label stays)
          focusRing={false}
          style={styles.perch}
        >
          {crumbs.map((id) => (
            <Crumb
              key={id}
              onDone={() => setCrumbs((c) => c.filter((x) => x !== id))}
            />
          ))}
          {hearts.map((id) => (
            <Heart
              key={id}
              onDone={() => setHearts((h) => h.filter((x) => x !== id))}
            />
          ))}
          {satiety === "hungry" && !pecking && (
            <Text style={styles.bubble}>🥺</Text>
          )}
          {mood === "sing" && <Text style={styles.notes}>♪ ♫</Text>}
          {mood === "sleepy" && <Text style={styles.notes}>💤</Text>}
          <View style={{ transform: [{ scaleX: facing }] }}>
            <Birb avatar={HOME_BIRB} size={BIRB_SIZE} mood={mood} />
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** One tossed crumb: arcs down in front of the birb, then vanishes */
function Crumb({ onDone }: { onDone: () => void }) {
  const fall = useRef(new Animated.Value(0)).current;
  // Scatter a little so a tap-storm doesn't stack identical crumbs
  const drift = useRef((Math.random() - 0.5) * 26).current;

  useEffect(() => {
    Animated.sequence([
      Animated.timing(fall, {
        toValue: 1,
        duration: 450,
        easing: Easing.in(Easing.quad),
        useNativeDriver: NATIVE_DRIVER,
      }),
      Animated.delay(500),
    ]).start(onDone);
  }, [fall, onDone]);

  return (
    <Animated.Text
      style={[
        styles.crumb,
        {
          opacity: fall.interpolate({
            inputRange: [0, 0.1, 1],
            outputRange: [0, 1, 1],
          }),
          transform: [
            {
              translateY: fall.interpolate({
                inputRange: [0, 1],
                outputRange: [-BIRB_SIZE * 0.9, 0],
              }),
            },
            { translateX: drift },
          ],
        },
      ]}
      pointerEvents="none"
    >
      🍞
    </Animated.Text>
  );
}

/** A heart floating up from a well-fed birb */
function Heart({ onDone }: { onDone: () => void }) {
  const rise = useRef(new Animated.Value(0)).current;
  const drift = useRef((Math.random() - 0.5) * 30).current;

  useEffect(() => {
    Animated.timing(rise, {
      toValue: 1,
      duration: 1100,
      easing: Easing.out(Easing.quad),
      useNativeDriver: NATIVE_DRIVER,
    }).start(onDone);
  }, [rise, onDone]);

  return (
    <Animated.Text
      style={[
        styles.heart,
        {
          opacity: rise.interpolate({
            inputRange: [0, 0.7, 1],
            outputRange: [1, 1, 0],
          }),
          transform: [
            {
              translateY: rise.interpolate({
                inputRange: [0, 1],
                outputRange: [0, -BIRB_SIZE],
              }),
            },
            { translateX: drift },
          ],
        },
      ]}
      pointerEvents="none"
    >
      💖
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  roamer: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  notes: {
    position: "absolute",
    top: -4,
    left: 2,
    fontSize: FONT.size.base,
    zIndex: 2,
  },
  perch: {
    alignItems: "center",
    justifyContent: "flex-end",
    width: BIRB_SIZE + 24,
    height: BIRB_SIZE + 28,
  },
  bubble: {
    position: "absolute",
    top: -2,
    right: 0,
    fontSize: FONT.size.lg,
  },
  crumb: {
    position: "absolute",
    bottom: 2,
    fontSize: FONT.size.sm,
    zIndex: 2,
  },
  heart: {
    position: "absolute",
    top: 6,
    fontSize: FONT.size.base,
    zIndex: 2,
  },
});
