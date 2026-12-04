import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import type { BirbAvatar } from "@/birb/avatar";

const NATIVE_DRIVER = Platform.OS !== "web";

export type BirbMood =
  | "idle"
  | "happy"
  | "sad"
  | "nervous"
  | "party"
  | "eating"
  // Free-roaming life: travel gaits and the little things birbs do between
  | "hop"
  | "flying"
  | "sing"
  | "preen"
  | "sleepy";

interface BirbProps {
  avatar: BirbAvatar;
  /** Overall square size in px — everything inside scales with it */
  size: number;
  mood?: BirbMood;
  /** false = static (avatar chips in lists); true = living companion */
  animate?: boolean;
}

/**
 * The birb itself: a round little bird built entirely from Views and
 * border-radius (no SVG dependency). One component for both jobs — a tiny
 * static avatar chip and the full animated companion.
 *
 * All motion sits on a handful of Animated values driven per mood; purely
 * decorative, so everything is fire-and-forget loops that stop on unmount.
 */
export function Birb({ avatar, size, mood = "idle", animate = true }: BirbProps) {
  const bob = useRef(new Animated.Value(0)).current; // 0..1 breathing loop
  const hop = useRef(new Animated.Value(0)).current; // px, negative = up
  const shake = useRef(new Animated.Value(0)).current; // -1..1 → ±x
  const squish = useRef(new Animated.Value(1)).current; // body scaleY
  const tilt = useRef(new Animated.Value(0)).current; // -1..1 → ±deg
  const flap = useRef(new Animated.Value(0)).current; // 0..1 wing lift
  const blink = useRef(new Animated.Value(1)).current; // eye scaleY

  useEffect(() => {
    bob.setValue(0);
    hop.setValue(0);
    shake.setValue(0);
    squish.setValue(1);
    tilt.setValue(0);
    flap.setValue(0);
    blink.setValue(1);
    if (!animate) return;

    const running: Animated.CompositeAnimation[] = [];
    const start = (a: Animated.CompositeAnimation) => {
      running.push(a);
      a.start();
    };
    const timing = (
      value: Animated.Value,
      toValue: number,
      duration: number,
      easing = Easing.inOut(Easing.sin),
    ) =>
      Animated.timing(value, {
        toValue,
        duration,
        easing,
        useNativeDriver: NATIVE_DRIVER,
      });

    // Every mood blinks — it's what makes the blob read as alive. A sleepy
    // birb keeps the lids low instead, which is the whole sleepy look.
    if (mood === "sleepy") {
      start(timing(blink, 0.3, 900));
    } else {
      start(
        Animated.loop(
          Animated.sequence([
            Animated.delay(mood === "nervous" ? 900 : 2600),
            timing(blink, 0.12, 70),
            timing(blink, 1, 110),
          ]),
        ),
      );
    }

    const flapLoop = (duration: number) =>
      Animated.loop(
        Animated.sequence([timing(flap, 1, duration), timing(flap, 0, duration)]),
      );
    const hopLoop = (height: number, pause: number) =>
      Animated.loop(
        Animated.sequence([
          timing(hop, -height, 170, Easing.out(Easing.quad)),
          timing(hop, 0, 220, Easing.bounce),
          Animated.delay(pause),
        ]),
      );

    switch (mood) {
      case "idle":
        start(
          Animated.loop(
            Animated.sequence([timing(bob, 1, 1500), timing(bob, 0, 1500)]),
          ),
        );
        break;
      case "happy":
        start(hopLoop(size * 0.26, 140));
        start(flapLoop(130));
        break;
      case "sad":
        start(timing(squish, 0.86, 600));
        start(timing(tilt, 0.6, 600));
        start(
          Animated.loop(
            Animated.sequence([timing(bob, 1, 2600), timing(bob, 0, 2600)]),
          ),
        );
        break;
      case "nervous":
        start(
          Animated.loop(
            Animated.sequence([
              timing(shake, 1, 60, Easing.linear),
              timing(shake, -1, 60, Easing.linear),
            ]),
          ),
        );
        start(flapLoop(240));
        break;
      case "party":
        start(hopLoop(size * 0.34, 40));
        start(flapLoop(100));
        start(
          Animated.loop(
            Animated.sequence([
              timing(tilt, 1, 170),
              timing(tilt, -1, 170),
            ]),
          ),
        );
        break;
      case "eating":
        // Quick pecks: lean down hard, snap back, tiny pause
        start(
          Animated.loop(
            Animated.sequence([
              timing(squish, 0.72, 110, Easing.out(Easing.quad)),
              timing(squish, 1, 150),
              timing(squish, 0.78, 100, Easing.out(Easing.quad)),
              timing(squish, 1, 160),
              Animated.delay(240),
            ]),
          ),
        );
        break;
      case "hop":
        // Travel gait: constant little hops, wings steadying each landing
        start(hopLoop(size * 0.18, 50));
        start(flapLoop(210));
        break;
      case "flying":
        // Airborne: lifted off the feet, wings going hard
        start(timing(hop, -size * 0.2, 180, Easing.out(Easing.quad)));
        start(flapLoop(90));
        start(
          Animated.loop(
            Animated.sequence([timing(bob, 1, 420), timing(bob, 0, 420)]),
          ),
        );
        break;
      case "sing":
        // Beak to the sky, swaying to its own tune
        start(
          Animated.loop(
            Animated.sequence([timing(tilt, 0.55, 360), timing(tilt, -0.55, 360)]),
          ),
        );
        start(
          Animated.loop(
            Animated.sequence([timing(bob, 1, 360), timing(bob, 0, 360)]),
          ),
        );
        break;
      case "preen":
        // Head buried in the wing, little grooming nibbles
        start(timing(tilt, -0.9, 320));
        start(
          Animated.loop(
            Animated.sequence([
              timing(squish, 0.9, 260),
              timing(squish, 0.98, 260),
            ]),
          ),
        );
        break;
      case "sleepy":
        start(timing(squish, 0.88, 900));
        start(
          Animated.loop(
            Animated.sequence([timing(bob, 1, 3200), timing(bob, 0, 3200)]),
          ),
        );
        break;
    }

    return () => {
      for (const a of running) a.stop();
    };
  }, [mood, animate, size, bob, hop, shake, squish, tilt, flap, blink]);

  // Shorthand: fraction of the overall size
  const s = (f: number) => size * f;

  const bobY = bob.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -s(0.045)],
  });
  const shakeX = shake.interpolate({
    inputRange: [-1, 1],
    outputRange: [-s(0.03), s(0.03)],
  });
  const tiltDeg = tilt.interpolate({
    inputRange: [-1, 1],
    outputRange: ["-9deg", "9deg"],
  });
  const wingLift = flap.interpolate({
    inputRange: [0, 1],
    outputRange: ["12deg", "-55deg"],
  });
  const wingLiftMirror = flap.interpolate({
    inputRange: [0, 1],
    outputRange: ["-12deg", "55deg"],
  });

  const eyeSize = s(0.1);
  const facingFlip = avatar.facing === "left" ? -1 : 1;

  return (
    <View
      style={{ width: size, height: size }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "flex-end",
          transform: [
            { translateY: Animated.add(bobY, hop) },
            { translateX: shakeX },
            { rotate: tiltDeg },
            { scaleX: facingFlip },
          ],
        }}
      >
        {/* Feet — peek out under the body */}
        <View style={{ flexDirection: "row", gap: s(0.14), marginBottom: 0 }}>
          {[0, 1].map((i) => (
            <View
              key={i}
              style={{
                width: s(0.1),
                height: s(0.07),
                borderTopLeftRadius: s(0.03),
                borderTopRightRadius: s(0.03),
                backgroundColor: avatar.beak,
              }}
            />
          ))}
        </View>

        {/* Body (squishes from the feet up) */}
        <Animated.View
          style={{
            position: "absolute",
            bottom: s(0.04),
            width: s(0.78),
            height: s(0.72),
            borderTopLeftRadius: s(0.39),
            borderTopRightRadius: s(0.39),
            borderBottomLeftRadius: s(0.3),
            borderBottomRightRadius: s(0.3),
            backgroundColor: avatar.body,
            alignItems: "center",
            transform: [{ scaleY: squish }],
          }}
        >
          {/* Tail nub */}
          <View
            style={{
              position: "absolute",
              left: -s(0.09),
              bottom: s(0.16),
              width: s(0.2),
              height: s(0.12),
              borderRadius: s(0.06),
              backgroundColor: avatar.wing,
              transform: [{ rotate: "-30deg" }],
            }}
          />

          {/* Belly */}
          <View
            style={{
              position: "absolute",
              bottom: 0,
              width: s(0.46),
              height: s(0.36),
              borderTopLeftRadius: s(0.23),
              borderTopRightRadius: s(0.23),
              borderBottomLeftRadius: s(0.18),
              borderBottomRightRadius: s(0.18),
              backgroundColor: avatar.belly,
            }}
          />

          {/* Wings */}
          <Animated.View
            style={{
              position: "absolute",
              left: -s(0.015),
              top: s(0.28),
              width: s(0.17),
              height: s(0.3),
              borderRadius: s(0.09),
              backgroundColor: avatar.wing,
              transform: [{ rotate: wingLift }],
            }}
          />
          <Animated.View
            style={{
              position: "absolute",
              right: -s(0.015),
              top: s(0.28),
              width: s(0.17),
              height: s(0.3),
              borderRadius: s(0.09),
              backgroundColor: avatar.wing,
              transform: [{ rotate: wingLiftMirror }],
            }}
          />

          {/* Face */}
          <View
            style={{
              position: "absolute",
              top: s(0.17),
              flexDirection: "row",
              alignItems: "center",
              gap: s(0.14),
            }}
          >
            {[0, 1].map((i) => (
              <Animated.View
                key={i}
                style={{
                  width: eyeSize,
                  height: eyeSize,
                  borderRadius: eyeSize / 2,
                  backgroundColor: "#1d1d26",
                  transform: [{ scaleY: blink }],
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    top: eyeSize * 0.18,
                    left: eyeSize * 0.5,
                    width: eyeSize * 0.32,
                    height: eyeSize * 0.32,
                    borderRadius: eyeSize * 0.16,
                    backgroundColor: "#ffffff",
                  }}
                />
              </Animated.View>
            ))}
          </View>

          {/* Beak — a rotated square reads as a diamond */}
          <View
            style={{
              position: "absolute",
              top: s(0.3),
              width: s(0.11),
              height: s(0.11),
              borderRadius: s(0.02),
              backgroundColor: avatar.beak,
              transform: [{ rotate: "45deg" }, { scaleY: 0.8 }],
            }}
          />

          {/* Blush */}
          {[-1, 1].map((side) => (
            <View
              key={side}
              style={{
                position: "absolute",
                top: s(0.31),
                ...(side === -1 ? { left: s(0.08) } : { right: s(0.08) }),
                width: s(0.1),
                height: s(0.06),
                borderRadius: s(0.04),
                backgroundColor: "rgba(255, 120, 160, 0.45)",
              }}
            />
          ))}

          <Accessory avatar={avatar} s={s} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** Headwear & friends — all absolute children of the body */
function Accessory({
  avatar,
  s,
}: {
  avatar: BirbAvatar;
  s: (f: number) => number;
}) {
  const c = avatar.accessoryColor;
  switch (avatar.accessory) {
    case "cap":
      return (
        <>
          <View
            style={{
              position: "absolute",
              top: -s(0.055),
              width: s(0.46),
              height: s(0.17),
              borderTopLeftRadius: s(0.23),
              borderTopRightRadius: s(0.23),
              backgroundColor: c,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: s(0.09),
              right: s(0.05),
              width: s(0.22),
              height: s(0.05),
              borderRadius: s(0.025),
              backgroundColor: c,
            }}
          />
        </>
      );
    case "bow":
      return (
        <View
          style={{
            position: "absolute",
            top: -s(0.05),
            right: s(0.1),
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: s(0.13),
              height: s(0.1),
              borderRadius: s(0.03),
              backgroundColor: c,
              transform: [{ rotate: "-20deg" }],
            }}
          />
          <View
            style={{
              width: s(0.055),
              height: s(0.055),
              borderRadius: s(0.03),
              backgroundColor: c,
              marginHorizontal: -s(0.012),
              zIndex: 1,
            }}
          />
          <View
            style={{
              width: s(0.13),
              height: s(0.1),
              borderRadius: s(0.03),
              backgroundColor: c,
              transform: [{ rotate: "20deg" }],
            }}
          />
        </View>
      );
    case "headphones":
      return (
        <>
          <View
            style={{
              position: "absolute",
              top: -s(0.045),
              width: s(0.6),
              height: s(0.3),
              borderTopLeftRadius: s(0.3),
              borderTopRightRadius: s(0.3),
              borderWidth: s(0.045),
              borderBottomWidth: 0,
              borderColor: c,
            }}
          />
          {[-1, 1].map((side) => (
            <View
              key={side}
              style={{
                position: "absolute",
                top: s(0.17),
                ...(side === -1 ? { left: -s(0.045) } : { right: -s(0.045) }),
                width: s(0.13),
                height: s(0.17),
                borderRadius: s(0.05),
                backgroundColor: c,
              }}
            />
          ))}
        </>
      );
    case "sunglasses":
      return (
        <View
          style={{
            position: "absolute",
            top: s(0.15),
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: s(0.15),
              height: s(0.12),
              borderRadius: s(0.045),
              backgroundColor: "#15151c",
            }}
          />
          <View
            style={{ width: s(0.08), height: s(0.03), backgroundColor: "#15151c" }}
          />
          <View
            style={{
              width: s(0.15),
              height: s(0.12),
              borderRadius: s(0.045),
              backgroundColor: "#15151c",
            }}
          />
        </View>
      );
    case "sprout":
      return (
        <>
          <View
            style={{
              position: "absolute",
              top: -s(0.1),
              width: s(0.03),
              height: s(0.12),
              borderRadius: s(0.015),
              backgroundColor: "#3fa05a",
            }}
          />
          <View
            style={{
              position: "absolute",
              top: -s(0.14),
              left: s(0.41),
              width: s(0.12),
              height: s(0.07),
              borderRadius: s(0.05),
              backgroundColor: "#5cc478",
              transform: [{ rotate: "-35deg" }],
            }}
          />
        </>
      );
    case "scarf":
      return (
        <>
          <View
            style={{
              position: "absolute",
              top: s(0.42),
              width: s(0.56),
              height: s(0.1),
              borderRadius: s(0.05),
              backgroundColor: c,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: s(0.48),
              right: s(0.13),
              width: s(0.1),
              height: s(0.17),
              borderBottomLeftRadius: s(0.04),
              borderBottomRightRadius: s(0.04),
              backgroundColor: c,
            }}
          />
        </>
      );
    default:
      return null;
  }
}
